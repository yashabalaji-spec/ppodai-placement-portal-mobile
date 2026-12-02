import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const appiumUrl = (process.env.APPIUM_URL ?? 'http://127.0.0.1:4723').replace(/\/+$/, '');
const outputDirectory = path.resolve(process.env.DEMO_OUTPUT_DIR ?? 'demo-output');
const screenshotDirectory = path.join(outputDirectory, 'screenshots');
const recordVideo = process.env.DEMO_RECORD_VIDEO !== '0';
const results = [];
const screenshotFiles = [];
const videoFiles = [];
const videoNotes = [];
let sessionId;
let videoStartedAt = 0;
let videoSegment = 0;

const roles = [
  { id: 'admin', label: 'Admin', modules: ['Placement overview', 'Manage drives', 'Attendance check-in'] },
  { id: 'principal', label: 'Principal', modules: ['Placement overview', 'Attendance records'] },
  { id: 'faculty-management', label: 'Faculty Management', modules: ['Placement overview'] },
  { id: 'placement-dean', label: 'Placement Dean', modules: ['Placement overview', 'Manage drives', 'Attendance check-in'] },
  { id: 'hod', label: 'HOD', modules: ['Profile correction requests', 'Department attendance'] },
  { id: 'pcc', label: 'PCC', modules: ['Placement analytics', 'Manage drives', 'Attendance check-in', 'Notification audit'] },
  { id: 'fpc', label: 'FPC', modules: ['Student verification'] },
  { id: 'spc', label: 'SPC', modules: ['Department notices'] },
  { id: 'student', label: 'Student', modules: ['My profile', 'Eligible drives', 'Applications', 'Resume', 'Profile corrections', 'Placement opt-out', 'Off-campus offers', 'Bond acceptance', 'Notifications'] },
  { id: 'hr', label: 'HR', modules: ['Candidate review & ATS', 'Screening reports'] },
];

const unavailableWorkflows = [
  {
    workflow: 'PCC Excel export from the mobile demo workspace',
    status: 'not-available',
    reason: 'There is no export control in the local demo UI or local demo API. Separate backend XLSX endpoints are not connected to this offline walkthrough.',
  },
  {
    workflow: 'Production persistence and live communication',
    status: 'not-run',
    reason: 'The walkthrough uses local in-memory fictional data. It intentionally does not connect to PostgreSQL, email, SMS, WhatsApp, or push providers.',
  },
  {
    workflow: 'Resume PDF download and HR resume file viewing',
    status: 'not-available',
    reason: 'The app exposes a profile-derived resume draft and a synthetic HR profile snapshot; downloadable/private PDF storage is not implemented.',
  },
];

const knownGaps = [
  'Admin user/role/department management and several staff workflows are placeholders or absent.',
  'Faculty Management, Principal, Placement Dean, and HOD production workflows are not backed by persistent mobile API operations.',
  'PCC Excel export is absent from the local mobile demo UI; backend export endpoints are separate and require backend integration.',
  'Drive reminder tracking is a local simulation; no scheduler or provider delivery is exercised.',
  'The student registration walkthrough simulates verification only and does not create an account.',
  'Resume PDF download/sharing, private file storage, and HR resume file viewing are not implemented.',
  'HR candidates and jobs are synthetic in-memory fixtures; candidate screening uses deterministic rules and is not Gemini/AI screening.',
  'WhatsApp, push notifications, camera/barcode scanning, and provider delivery confirmations are not configured.',
  'Live backend functionality depends on a separate PostgreSQL database, migrations, approved email/SMS configuration, and provisioned staff accounts.',
];

function delay(milliseconds) {
  return new Promise(resolve => setTimeout(resolve, milliseconds));
}

async function request(method, route, body, timeoutMs = 30_000) {
  const response = await fetch(`${appiumUrl}${route}`, {
    method,
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = payload?.value?.message ?? payload?.message ?? response.statusText;
    throw new Error(`${method} ${route}: ${message}`);
  }
  if (payload?.value?.error) {
    throw new Error(`${method} ${route}: ${payload.value.message ?? payload.value.error}`);
  }
  return payload.value;
}

function elementId(element) {
  return element?.['element-6066-11e4-a52e-4f735466cecf'] ?? element?.ELEMENT;
}

async function findElement(using, value) {
  try {
    const result = await request('POST', `/session/${sessionId}/element`, { using, value });
    return result;
  } catch (error) {
    if (/no such element|could not be located|element not found/i.test(error.message)) return null;
    throw error;
  }
}

function textSelector(text, contains = false) {
  const method = contains ? 'textContains' : 'text';
  return `new UiSelector().${method}(${JSON.stringify(text)})`;
}

async function findText(text, contains = false) {
  return findElement('-android uiautomator', textSelector(text, contains));
}

async function findAccessible(label) {
  return findElement('accessibility id', label);
}

async function scroll(direction) {
  const { width, height } = await request('GET', `/session/${sessionId}/window/rect`);
  await request('POST', `/session/${sessionId}/execute/sync`, {
    script: 'mobile: scrollGesture',
    args: [{
      left: Math.round(width * 0.16),
      top: Math.round(height * 0.15),
      width: Math.round(width * 0.68),
      height: Math.round(height * 0.66),
      direction,
      percent: 0.68,
    }],
  });
}

async function waitFor(find, label, timeout = 20_000) {
  const until = Date.now() + timeout;
  while (Date.now() < until) {
    const element = await find();
    if (element) return element;
    await delay(500);
  }
  throw new Error(`Timed out waiting for visible control/text: ${label}`);
}

async function findAfterScrolling(find, label, direction = 'down') {
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const element = await find();
    if (element) return element;
    if (attempt < 5) {
      await scroll(direction);
      await delay(500);
    }
  }
  throw new Error(`Could not locate control/text after scrolling ${direction}: ${label}`);
}

async function click(element, label) {
  const id = elementId(element);
  if (!id) throw new Error(`Appium returned no element ID for ${label}.`);
  await request('POST', `/session/${sessionId}/element/${encodeURIComponent(id)}/click`, {});
  await delay(450);
}

async function tapText(text, direction = 'down') {
  const element = await findAfterScrolling(() => findText(text), text, direction);
  await click(element, text);
}

async function tapAccessible(label, direction = 'down') {
  const element = await findAfterScrolling(
    async () => (await findAccessible(label)) ?? findText(label),
    label,
    direction,
  );
  await click(element, label);
}

async function enterText(label, text) {
  const element = await findAfterScrolling(
    () => findAccessible(label),
    label,
  );
  const id = elementId(element);
  if (!id) throw new Error(`Appium returned no element ID for ${label}.`);
  await request('POST', `/session/${sessionId}/element/${encodeURIComponent(id)}/clear`, {});
  await request('POST', `/session/${sessionId}/element/${encodeURIComponent(id)}/value`, {
    text,
    value: Array.from(text),
  });
  const keyboardShown = await request(
    'GET',
    `/session/${sessionId}/appium/device/is_keyboard_shown`,
  );
  if (keyboardShown) {
    await request('POST', `/session/${sessionId}/appium/device/hide_keyboard`, {});
  }
  await delay(350);
}

async function assertText(text, contains = false, timeout = 20_000) {
  await waitFor(() => findText(text, contains), text, timeout);
}

async function assertTextAfterScrolling(text, contains = false) {
  await findAfterScrolling(() => findText(text, contains), text);
}

async function capture(name) {
  const file = `${name.replace(/[^a-zA-Z0-9_-]+/g, '-').toLowerCase()}.png`;
  const destination = path.join(screenshotDirectory, file);
  const image = await request('GET', `/session/${sessionId}/screenshot`);
  await writeFile(destination, Buffer.from(image, 'base64'));
  const relativePath = path.relative(outputDirectory, destination).replaceAll('\\', '/');
  if (!screenshotFiles.includes(relativePath)) screenshotFiles.push(relativePath);
}

async function startVideoSegment() {
  if (!recordVideo) return;
  try {
    videoSegment += 1;
    await request('POST', `/session/${sessionId}/appium/start_recording_screen`, {
      options: { timeLimit: 180, videoType: 'mp4', bitRate: 2_000_000 },
    });
    videoStartedAt = Date.now();
  } catch (error) {
    videoNotes.push(`Screen recording could not start: ${error.message}`);
    videoStartedAt = 0;
  }
}

async function stopVideoSegment() {
  if (!videoStartedAt) return;
  const segmentName = `ppodai-demo-part-${String(videoSegment).padStart(2, '0')}.mp4`;
  try {
    const encodedVideo = await request('POST', `/session/${sessionId}/appium/stop_recording_screen`, {});
    if (typeof encodedVideo === 'string' && encodedVideo.length > 0) {
      const destination = path.join(outputDirectory, segmentName);
      await writeFile(destination, Buffer.from(encodedVideo, 'base64'));
      videoFiles.push(segmentName);
    } else {
      videoNotes.push(`Screen recording segment ${videoSegment} returned no video data.`);
    }
  } catch (error) {
    videoNotes.push(`Screen recording segment ${videoSegment} could not be saved: ${error.message}`);
  } finally {
    videoStartedAt = 0;
  }
}

async function rotateVideoIfNeeded() {
  if (videoStartedAt && Date.now() - videoStartedAt >= 135_000) {
    await stopVideoSegment();
    await startVideoSegment();
  }
}

async function step(name, action) {
  const startedAt = Date.now();
  try {
    await action();
    results.push({ name, status: 'passed', durationMs: Date.now() - startedAt });
    console.log(`[PASS] ${name}`);
  } catch (error) {
    results.push({
      name,
      status: 'failed',
      durationMs: Date.now() - startedAt,
      error: error instanceof Error ? error.message : String(error),
    });
    console.log(`[FAIL] ${name}: ${error instanceof Error ? error.message : String(error)}`);
  }
  await rotateVideoIfNeeded();
}

async function loginAs(role) {
  await tapText('Open local demo accounts (simulated)');
  await tapAccessible(`Use ${role.label} demo account`);
  await tapAccessible('Sign in');
  await assertText(`${role.label.toUpperCase()} WORKSPACE`);
  await assertText('DEMO MODE', true);
  await delay(700);
  await capture(`${role.id}-dashboard`);
}

async function goHome(role) {
  await tapText('Home', 'up');
  await assertText(`${role.label.toUpperCase()} WORKSPACE`);
}

async function visitModule(role, label, action) {
  let entered = false;
  await step(`${role.label}: open ${label}`, async () => {
    await tapAccessible(label);
    entered = true;
    await assertText('Refresh data', false, 10_000);
    await delay(900);
    await capture(`${role.id}-${label}`);
  });
  if (entered && action) {
    await step(`${role.label}: interact with ${label}`, action);
  }
  if (entered) {
    await step(`${role.label}: return from ${label} to dashboard`, () => goHome(role));
  }
}

async function signOut(role) {
  await step(`${role.label}: sign out`, async () => {
    await tapAccessible('Sign Out');
    await assertText('Welcome back');
    await capture(`${role.id}-signed-out`);
  });
}

function markdownReport(report) {
  const lines = [
    '# GAT PPODAI Android demo execution report',
    '',
    `- Run time: ${report.generatedAt}`,
    `- Device: ${report.device}`,
    `- Build: ${report.build}`,
    `- Passed: ${report.summary.passed}`,
    `- Failed: ${report.summary.failed}`,
    `- Screenshots: ${report.screenshots.length}`,
    `- Video segments: ${report.videos.length}`,
    '',
    '## Executed workflows',
    '',
    '| Status | Workflow | Duration | Details |',
    '|---|---|---:|---|',
    ...report.steps.map(item =>
      `| ${item.status} | ${item.name} | ${item.durationMs} ms | ${(item.error ?? '').replaceAll('|', '\\|')} |`,
    ),
    '',
    '## Screenshots',
    '',
    ...report.screenshots.map(file => `- [${file}](./${file})`),
    '',
    '## Video',
    '',
    ...(report.videos.length
      ? report.videos.map(file => `- [${file}](./${file})`)
      : ['No usable video segment was captured.', ...report.videoNotes.map(note => `- ${note}`)]),
    '',
    '## Explicitly unavailable or not-run workflows',
    '',
    ...report.unavailableWorkflows.map(item => `- **${item.status}: ${item.workflow}.** ${item.reason}`),
    '',
    '## Known feature gaps',
    '',
    ...report.knownGaps.map(item => `- ${item}`),
    '',
  ];
  return lines.join('\n').trimEnd();
}

async function run() {
  await mkdir(screenshotDirectory, { recursive: true });
  const status = await request('GET', '/status');
  if (!status?.ready) throw new Error('Appium server is not ready.');

  const session = await request('POST', '/session', {
    capabilities: {
      alwaysMatch: {
        platformName: 'Android',
        'appium:automationName': 'UiAutomator2',
        'appium:deviceName': process.env.ANDROID_DEVICE_NAME ?? 'Pixel_6',
        'appium:udid': process.env.ANDROID_UDID ?? 'emulator-5554',
        'appium:appPackage': 'com.gatppodaimobile',
        'appium:appActivity': '.MainActivity',
        'appium:noReset': false,
        'appium:forceAppLaunch': true,
        'appium:newCommandTimeout': 3600,
        'appium:appWaitDuration': 60_000,
        'appium:uiautomator2ServerLaunchTimeout': 120_000,
        'appium:uiautomator2ServerInstallTimeout': 120_000,
        'appium:adbExecTimeout': 120_000,
      },
    },
  }, 180_000);
  sessionId = session.sessionId;

  try {
    await assertText('Welcome back', false, 45_000);
    await capture('00-login');
    await startVideoSegment();

    await step('Student registration: complete a fictional local verification simulation', async () => {
      await tapText('Try registration demo (no delivery)');
      await tapAccessible('Fill fictional demo details');
      await tapAccessible('Create account and send verification codes');
      await assertText('no messages are sent', true);
      await tapAccessible('Verify');
      await tapAccessible('Verify');
      await assertText('Simulation complete');
      await capture('01-registration-simulation');
      await tapAccessible('Done');
      await assertText('Welcome back');
    });

    const admin = roles[0];
    await step('Admin: authenticate and open dashboard', () => loginAs(admin));
    for (const module of admin.modules) {
      await visitModule(admin, module);
    }
    await signOut(admin);

    for (const role of roles.slice(1, 4)) {
      await step(`${role.label}: authenticate and open dashboard`, () => loginAs(role));
      for (const module of role.modules) {
        await visitModule(role, module);
      }
      await signOut(role);
    }

    const student = roles.find(role => role.id === 'student');
    await step('Student: authenticate for profile correction request', () => loginAs(student));
    await visitModule(student, 'Profile corrections', async () => {
      await tapAccessible('Submit correction request');
      await assertText('Status: pending');
      await capture('student-correction-submitted');
    });
    await signOut(student);

    const hod = roles.find(role => role.id === 'hod');
    await step('HOD: authenticate and open department workspace', () => loginAs(hod));
    await visitModule(hod, 'Profile correction requests', async () => {
      await assertText('Demo Student Aarav', true);
      const page = await request('GET', `/session/${sessionId}/source`);
      if (page.includes('Demo Student Isha')) {
        throw new Error('HOD correction review exposed a student outside the assigned CSE department.');
      }
      await capture('hod-department-corrections');
      await tapAccessible('Approve & unlock');
      await delay(700);
    });
    await visitModule(hod, 'Department attendance', async () => {
      await assertText('Demo Student Aarav', true);
      const page = await request('GET', `/session/${sessionId}/source`);
      if (page.includes('Demo Student Isha')) {
        throw new Error('HOD attendance exposed a student outside the assigned CSE department.');
      }
      await capture('hod-department-attendance');
    });
    await signOut(hod);

    const pcc = roles.find(role => role.id === 'pcc');
    await step('PCC: authenticate and open dashboard', () => loginAs(pcc));
    await visitModule(pcc, 'Placement analytics');
    await visitModule(pcc, 'Manage drives', async () => {
      await tapAccessible('Publish drive');
      await assertText('Bluebird Demo Works', true);
      await assertText('Demo Mobile Associate', true);
      await capture('pcc-company-and-drive-created');
      await tapAccessible('Set reminder count to 2');
      await assertText('Reminders (24h, 6h, 2h): 2', true);
      await capture('pcc-reminder-policy');
    });
    await visitModule(pcc, 'Attendance check-in', async () => {
      await tapAccessible('Scan / mark attended');
      await assertText('Attendance: YES', true);
      await capture('pcc-mock-attendance');
    });
    await visitModule(pcc, 'Notification audit');
    await signOut(pcc);

    const fpc = roles.find(role => role.id === 'fpc');
    await step('FPC: authenticate and open dashboard', () => loginAs(fpc));
    await visitModule(fpc, 'Student verification', async () => {
      await assertText('Demo Student Aarav', true);
      await tapAccessible('Verify');
      await assertText('verified', true);
      await capture('fpc-student-verified');
    });
    await signOut(fpc);

    const spc = roles.find(role => role.id === 'spc');
    await step('SPC: authenticate and open dashboard', () => loginAs(spc));
    await visitModule(spc, 'Department notices', async () => {
      await tapAccessible('Send notice');
      await assertText('Demo-only CSE placement preparation session.', true);
      await capture('spc-demo-notice');
    });
    await signOut(spc);

    await step('Student: authenticate for placement workflows', () => loginAs(student));
    await visitModule(student, 'My profile', async () => {
      await assertText('Profile editing: Open');
      await scroll('down');
      await capture('student-profile-academic-and-links');
      await scroll('down');
      await capture('student-profile-project-details');
      const projectDescription = 'Fictional Campus Planner project refreshed during the local demo.';
      await enterText('Project description', projectDescription);
      await tapAccessible('Save profile');
      await tapAccessible('Home', 'up');
      await assertText('STUDENT WORKSPACE', true);
      await tapAccessible('My profile');
      await assertTextAfterScrolling(projectDescription, true);
      await capture('student-profile-completed');
    });
    await visitModule(student, 'Eligible drives', async () => {
      await assertText('Eligible · Registration open', true);
      await assertText('Which project are you most proud of?', true);
      await enterText('Which project are you most proud of?', 'Campus Planner Demo');
      await capture('student-drive-eligibility-and-question');
      await tapAccessible('Register for drive');
      await assertText('Application: registered', true);
      await capture('student-drive-registration');
    });
    await visitModule(student, 'Applications', async () => {
      await assertText('registered', true);
      await capture('student-applications');
    });
    await visitModule(student, 'Resume', async () => {
      await tapAccessible('Generate resume draft');
      await assertText('Demo Student Aarav', true);
      await capture('student-resume-draft');
    });
    await visitModule(student, 'Profile corrections', async () => {
      await assertText('Status: approved', true);
      await capture('student-correction-approved');
    });
    await visitModule(student, 'Placement opt-out', async () => {
      await tapAccessible('Submit opt-out form');
      await assertText('Submission: submitted', true);
      await capture('student-opt-out');
    });
    await visitModule(student, 'Off-campus offers', async () => {
      await tapAccessible('Submit offer');
      await assertText('Fictional Demo Studio', true);
      await capture('student-off-campus-offer');
    });
    await visitModule(student, 'Bond acceptance', async () => {
      await tapAccessible('Accept bond terms');
      await assertText('Accepted on', true);
      await capture('student-bond-acceptance');
    });
    await visitModule(student, 'Notifications', async () => {
      await assertText('DEMO MODE', true);
      await capture('student-notifications');
      const markRead = await findAccessible('Mark as read');
      if (markRead) {
        await click(markRead, 'Mark as read');
        await assertText('Read', true);
      }
    });
    await signOut(student);

    await step('PCC: authenticate for registration list review', () => loginAs(pcc));
    await visitModule(pcc, 'Manage drives', async () => {
      await tapAccessible('View registered students');
      await assertText('1GA99CS001', true);
      await capture('pcc-student-registration-list');
      const lockButton = await findAccessible('Lock application');
      if (lockButton) {
        await click(lockButton, 'Lock application');
        await assertText('Unlock application');
        await capture('pcc-application-locked');
      } else {
        throw new Error('Registered application lock action was not available.');
      }
      await tapAccessible('Shortlist');
      await capture('pcc-application-shortlisted');
    });
    await signOut(pcc);

    const hr = roles.find(role => role.id === 'hr');
    await step('HR: authenticate and open dashboard', () => loginAs(hr));
    await visitModule(hr, 'Candidate review & ATS', async () => {
      await assertText('no Gemini or external AI service is called', true);
      await tapAccessible('Create mock job description');
      await assertText('Demo QA Associate', true);
      await tapAccessible('Evaluate for Demo QA Associate');
      await assertTextAfterScrolling('AI-generated: No', true);
      await capture('hr-deterministic-candidate-evaluation');
      await tapAccessible('Advance to shortlisted');
      await assertTextAfterScrolling('ATS stage: shortlisted', true);
      await capture('hr-candidate-shortlisted');
    });
    await visitModule(hr, 'Screening reports');
    await signOut(hr);

    await stopVideoSegment();
  } finally {
    if (sessionId) {
      await stopVideoSegment();
      await request('DELETE', `/session/${sessionId}`).catch(error => {
        videoNotes.push(`Appium session cleanup failed: ${error.message}`);
      });
    }
  }

  const report = {
    generatedAt: new Date().toISOString(),
    device: process.env.ANDROID_DEVICE_NAME ?? 'Pixel_6 Android emulator (API 35)',
    build: 'React Native Community CLI Android debug build',
    summary: {
      passed: results.filter(item => item.status === 'passed').length,
      failed: results.filter(item => item.status === 'failed').length,
    },
    steps: results,
    screenshots: screenshotFiles,
    videos: videoFiles,
    videoNotes,
    unavailableWorkflows,
    knownGaps,
  };
  await writeFile(path.join(outputDirectory, 'report.json'), `${JSON.stringify(report, null, 2)}\n`);
  await writeFile(path.join(outputDirectory, 'report.md'), `${markdownReport(report)}\n`);
  console.log(`Demo walkthrough: ${report.summary.passed} passed, ${report.summary.failed} failed.`);
  console.log(`Report: ${path.join(outputDirectory, 'report.md')}`);
  console.log(`Screenshots: ${screenshotFiles.length}; video segments: ${videoFiles.length}.`);
  if (report.summary.failed > 0) process.exitCode = 1;
}

run().catch(async error => {
  console.error(error instanceof Error ? error.stack : String(error));
  if (sessionId) {
    await stopVideoSegment();
    await request('DELETE', `/session/${sessionId}`).catch(() => {});
  }
  process.exitCode = 1;
});
