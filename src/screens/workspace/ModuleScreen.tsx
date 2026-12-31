import { useEffect, useState } from 'react';
import { Alert, Pressable, Share, StyleSheet, Text, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { AppScreen } from '../../components/AppScreen';
import { useAuth } from '../../auth/AuthContext';
import { workflowApi } from '../../services/workflowApi';
import type { PlacementDrive } from '../../domain/placement';
import { FeedbackMessage } from '../../components/FeedbackMessage';
import { FormField } from '../../components/FormField';
import { PrimaryButton } from '../../components/PrimaryButton';
import {
  mockCorrections,
  mockDeliveries,
  mockDrives,
  mockNotices,
  mockOffers,
  mockOptOuts,
  mockResume,
  mockSessionRepository,
  mockStudents,
  mockNotificationPreferences,
} from '../../data/mockRepositories';
import {
  isDuplicateRegistration,
  validateOffCampusOffer,
  validateResume,
  validateStudentProfile,
} from '../../services/placementRules';
import { colors } from '../../theme/colors';
import type { RootStackParamList } from '../../types/navigation';

type Props = NativeStackScreenProps<RootStackParamList, 'Module'>;

export function ModuleScreen({ route, navigation }: Props) {
  const { role, module } = route.params;
  const { accessToken } = useAuth();
  const student = mockStudents[0];
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<string | null>(null);
  const [registered, setRegistered] = useState<string[]>([]);
  const [serverDrives, setServerDrives] = useState<PlacementDrive[]>([]);
  const [drivesLoading, setDrivesLoading] = useState(false);
  const [companies, setCompanies] = useState<Array<{ id: string; name: string; industry: string | null; website: string | null; tier: string | null }>>([]);
  const [verificationQueue, setVerificationQueue] = useState<Array<{ userId: string; usn: string; fullName: string; departmentCode: string; cgpa: number; status: string; submittedAt: string }>>([]);
  const [profileName, setProfileName] = useState(student.name);
  const [profileUsn, setProfileUsn] = useState(student.usn);
  const [profileCgpa, setProfileCgpa] = useState(String(student.cgpa));
  const [profileBacklogs, setProfileBacklogs] = useState(String(student.backlogs));
  const [profileEmail, setProfileEmail] = useState(student.email);
  const [profilePhone, setProfilePhone] = useState(student.phone);
  const [resumeSummary, setResumeSummary] = useState(mockResume.summary);
  const [resumeEducation, setResumeEducation] = useState(mockResume.education);
  const [resumeSkills, setResumeSkills] = useState(mockResume.skills.join(', '));
  const [resumeGithub, setResumeGithub] = useState(mockResume.github);
  const [resumeLinkedin, setResumeLinkedin] = useState(mockResume.linkedin);
  const [optOutReason, setOptOutReason] = useState('');
  const [offerCompany, setOfferCompany] = useState('');
  const [offerRole, setOfferRole] = useState('');
  const [offerCtc, setOfferCtc] = useState('');
  const [offerDate, setOfferDate] = useState('');
  const [offerProof, setOfferProof] = useState('');
  const [emailPreference, setEmailPreference] = useState(mockNotificationPreferences.email);
  const [whatsappPreference, setWhatsappPreference] = useState(mockNotificationPreferences.whatsapp);
  const [inAppPreference, setInAppPreference] = useState(mockNotificationPreferences.inApp);
  const [reminderCount, setReminderCount] = useState(2);

  const lowerSearch = search.toLowerCase();
  const visibleDrives = serverDrives.filter(item =>
    `${item.company} ${item.role}`.toLowerCase().includes(lowerSearch),
  );
  const visibleStudents = mockStudents.filter(item =>
    `${item.name} ${item.usn}`.toLowerCase().includes(lowerSearch),
  );
  const isCompanyModule = /company|companies/i.test(module);
  const isDriveModule = /drive|registr|eligib|deadline|reminder/i.test(module);
  const isStudentModule = role === 'student';
  const isVerificationModule = /verification|correction|review/i.test(module);
  const isProfileModule = /profile|personal|academic|master/i.test(module);
  const isResumeModule = /resume|skills/i.test(module);
  const isOfferModule = /offer/i.test(module);
  const isOptOutModule = /opt-out/i.test(module);
  const isNotificationModule = /notification|notice|communication|announcement/i.test(module);
  const isConnectedModule = isDriveModule || isCompanyModule || (role === 'fpc' && isVerificationModule) || (role === 'student' && (isOfferModule || isNotificationModule));

  useEffect(() => {
    if (!isDriveModule || !accessToken) return;
    let active = true;
    setDrivesLoading(true);
    workflowApi.listDrives(accessToken).then(items => {
      if (active) setServerDrives(items);
    }).catch(error => {
      if (active) setStatus(error instanceof Error ? error.message : 'Could not load placement drives.');
    }).finally(() => {
      if (active) setDrivesLoading(false);
    });
    return () => { active = false; };
  }, [accessToken, isDriveModule]);

  useEffect(() => {
    if (!isCompanyModule || !accessToken) return;
    let active = true;
    workflowApi.listCompanies(accessToken).then(items => {
      if (active) setCompanies(items);
    }).catch(error => {
      if (active) setStatus(error instanceof Error ? error.message : 'Could not load companies.');
    });
    return () => { active = false; };
  }, [accessToken, isCompanyModule]);

  useEffect(() => {
    if (role !== 'fpc' || !isVerificationModule || !accessToken) return;
    let active = true;
    workflowApi.listVerificationQueue(accessToken).then(items => {
      if (active) setVerificationQueue(items);
    }).catch(error => {
      if (active) setStatus(error instanceof Error ? error.message : 'Could not load the verification queue.');
    });
    return () => { active = false; };
  }, [accessToken, isVerificationModule, role]);

  const exportText = async (title: string, content: string) => {
    try {
      await Share.share({ title, message: content });
      setStatus(`Text export opened for ${title}.`);
    } catch {
      setStatus('Export could not be opened. Please try again.');
    }
  };

  return (
    <AppScreen keyboardAware>
      <Pressable onPress={() => navigation.goBack()} style={styles.back}>
        <Text style={styles.backText}>‹ Back</Text>
      </Pressable>
      <Text style={styles.title}>{module}</Text>
      <Text style={styles.subtitle}>{role.replace('_', ' ').toUpperCase()} · {isConnectedModule ? 'Connected workflow' : 'Development preview'}</Text>
      {!isConnectedModule ? <FeedbackMessage message="This module is still a development preview; changes are not saved to PostgreSQL." tone="info" /> : null}
      <FormField label="Search" value={search} placeholder="Search records..." onChangeText={setSearch} />
      {status ? <FeedbackMessage message={status} tone={/could not|failed|not eligible|closed|error/i.test(status) ? 'error' : 'success'} /> : null}
      {isDriveModule && drivesLoading ? <FeedbackMessage message="Loading live placement drives…" tone="info" /> : null}
      {isCompanyModule ? companies.filter(company => company.name.toLowerCase().includes(lowerSearch)).map(company => (
        <View key={company.id} style={styles.card}>
          <Text style={styles.cardTitle}>{company.name}</Text>
          <Text style={styles.detail}>{company.industry ?? 'Industry not specified'} · {company.tier ?? 'Tier not set'}</Text>
          {company.website ? <Text style={styles.detail}>{company.website}</Text> : null}
        </View>
      )) : null}
      {isDriveModule && !drivesLoading && visibleDrives.length === 0 ? <FeedbackMessage message="No placement drives are currently available from the server." tone="info" /> : null}

      {isProfileModule && isStudentModule ? (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Student profile draft</Text>
          <FormField label="Full name" value={profileName} placeholder="Student name" onChangeText={setProfileName} />
          <FormField label="USN" value={profileUsn} placeholder="1GA21CS042" autoCapitalize="characters" onChangeText={setProfileUsn} />
          <FormField label="CGPA" value={profileCgpa} placeholder="8.50" keyboardType="decimal-pad" onChangeText={setProfileCgpa} />
          <FormField label="Backlogs" value={profileBacklogs} placeholder="0" keyboardType="number-pad" onChangeText={setProfileBacklogs} />
          <FormField label="Email" value={profileEmail} placeholder="student@gat.ac.in" keyboardType="email-address" autoCapitalize="none" onChangeText={setProfileEmail} />
          <FormField label="Phone" value={profilePhone} placeholder="9876543210" keyboardType="phone-pad" onChangeText={setProfilePhone} />
          <Text style={styles.detail}>Department: {student.department} · Batch: {student.batch} · Semester: {student.semester}</Text>
          <Text style={styles.detail}>UG/B.E.: CSE · Master's: Not applicable</Text>
          <PrimaryButton title="Submit mock profile for verification" onPress={() => {
            const errors = validateStudentProfile({
              name: profileName, usn: profileUsn, cgpa: Number(profileCgpa),
              backlogs: Number(profileBacklogs), email: profileEmail, phone: profilePhone,
            });
            setStatus(errors.length ? `Validation: ${errors.join(' ')}` : 'Mock profile submitted for verification. No permanent record was created.');
          }} />
        </View>
      ) : null}

      {isResumeModule && isStudentModule ? (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Resume builder · {mockResume.template} template</Text>
          <FormField label="Professional summary" value={resumeSummary} placeholder="Minimum 20 characters" onChangeText={setResumeSummary} />
          <FormField label="Education" value={resumeEducation} placeholder="Degree, college, year" onChangeText={setResumeEducation} />
          <FormField label="Skills (comma separated)" value={resumeSkills} placeholder="React, TypeScript" onChangeText={setResumeSkills} />
          <FormField label="GitHub" value={resumeGithub} placeholder="https://github.com/..." autoCapitalize="none" onChangeText={setResumeGithub} />
          <FormField label="LinkedIn" value={resumeLinkedin} placeholder="https://linkedin.com/in/..." autoCapitalize="none" onChangeText={setResumeLinkedin} />
          <PrimaryButton title="Save and preview mock resume" onPress={() => {
            const resume = {
              ...mockResume,
              summary: resumeSummary,
              education: resumeEducation,
              skills: resumeSkills.split(',').map(item => item.trim()).filter(Boolean),
              github: resumeGithub,
              linkedin: resumeLinkedin,
            };
            const errors = validateResume(resume);
            if (errors.length) {
              setStatus(`Validation: ${errors.join(' ')}`);
              return;
            }
            mockSessionRepository.updateResume(resume);
            setStatus(`Mock resume validated.\n\n${resumeSummary}\n\nEducation: ${resume.education}\nSkills: ${resume.skills.join(', ')}`);
          }} />
          <Text style={styles.detail}>Projects: {mockResume.projects.join(', ')}</Text>
          <Text style={styles.detail}>Internships: {mockResume.internships.join(', ')}</Text>
          <Text style={styles.detail}>Certifications: {mockResume.certifications.join(', ')}</Text>
          <Text style={styles.detail}>Achievements: {mockResume.achievements.join(', ')}</Text>
        </View>
      ) : null}

      {isOfferModule && isStudentModule ? (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Submit off-campus offer</Text>
          <FormField label="Company name" value={offerCompany} placeholder="Company" onChangeText={setOfferCompany} />
          <FormField label="Job role" value={offerRole} placeholder="Role" onChangeText={setOfferRole} />
          <FormField label="CTC (LPA)" value={offerCtc} placeholder="10" keyboardType="decimal-pad" onChangeText={setOfferCtc} />
          <FormField label="Offer date" value={offerDate} placeholder="2026-12-01" onChangeText={setOfferDate} />
          <FormField label="Proof link" value={offerProof} placeholder="https://..." autoCapitalize="none" onChangeText={setOfferProof} />
          <PrimaryButton title="Submit offer" onPress={async () => {
            const offer = { companyName: offerCompany, role: offerRole, ctc: Number(offerCtc), offerDate, proofLink: offerProof };
            const errors = validateOffCampusOffer(offer);
            if (errors.length) {
              setStatus(`Validation: ${errors.join(' ')}`);
              return;
            }
            if (!accessToken) { setStatus('Sign in again before submitting an offer.'); return; }
            try {
              const saved = await workflowApi.submitOffCampusOffer(accessToken, {
                companyName: offer.companyName, jobTitle: offer.role, employmentType: 'full_time',
                packageLpa: offer.ctc, offerDate: offer.offerDate, proofUrl: offer.proofLink || undefined,
              });
              setStatus(`Offer submitted for verification (${saved.id}).`);
            } catch (error) {
              setStatus(error instanceof Error ? error.message : 'Offer submission failed.');
            }
          }} />
          {mockOffers.map(offer => (
            <Text key={offer.id} style={styles.detail}>{offer.companyName} · {offer.role} · ₹{offer.ctc} LPA · {offer.status}</Text>
          ))}
        </View>
      ) : null}

      {isOptOutModule && isStudentModule ? (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Placement opt-out</Text>
          <FormField label="Reason" value={optOutReason} placeholder="Explain why you are opting out" onChangeText={setOptOutReason} />
          <PrimaryButton title="Submit mock opt-out" onPress={() => {
            if (optOutReason.trim().length < 10) {
              setStatus('Validation: Reason must be at least 10 characters.');
              return;
            }
            Alert.alert('Confirm mock opt-out', 'Submit this development-only opt-out request?', [
              { text: 'Cancel', style: 'cancel' },
              { text: 'Submit', onPress: () => {
                mockSessionRepository.submitOptOut({
                  id: `optout-${mockOptOuts.length + 1}`,
                  studentUsn: student.usn,
                  reason: optOutReason,
                  status: 'Submitted',
                });
                setStatus('Mock opt-out submitted.');
              } },
            ]);
          }} />
        </View>
      ) : null}

      {isNotificationModule && isStudentModule ? (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Notification preferences</Text>
          {([
            ['Email', emailPreference, setEmailPreference],
            ['WhatsApp', whatsappPreference, setWhatsappPreference],
            ['In-app', inAppPreference, setInAppPreference],
          ] as const).map(([label, value, setter]) => (
            <Pressable key={label} onPress={() => setter(!value)} style={[styles.toggle, value && styles.toggleActive]}>
              <Text style={[styles.toggleText, value && styles.toggleTextActive]}>{label}: {value ? 'On' : 'Off'}</Text>
            </Pressable>
          ))}
          <PrimaryButton title="Save preferences" onPress={async () => {
            if (!accessToken) { setStatus('Sign in again before saving preferences.'); return; }
            try {
              await workflowApi.saveNotificationPreferences(accessToken, { email: emailPreference, whatsapp: whatsappPreference, inApp: inAppPreference, push: false });
              setStatus('Notification preferences saved to PostgreSQL.');
            } catch (error) {
              setStatus(error instanceof Error ? error.message : 'Could not save notification preferences.');
            }
          }} />
        </View>
      ) : null}

      {isDriveModule ? visibleDrives.map(drive => {
        const duplicate = isDuplicateRegistration(registered, drive.id);
        return (
          <View key={drive.id} style={styles.card}>
            <Text style={styles.cardTitle}>{drive.company} · {drive.role}</Text>
            <Text style={styles.detail}>CTC: ₹{drive.ctc} LPA · Date: {drive.date}</Text>
            <Text style={styles.detail}>
              Opens: {drive.opensAt ? new Date(drive.opensAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) : 'Not set'} IST
            </Text>
            <Text style={styles.detail}>
              Deadline: {new Date(drive.deadline).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST
            </Text>
            <Text style={styles.detail}>Departments: {drive.departments.join(', ')}</Text>
            <Text style={styles.detail}>CGPA: {drive.minCgpa} · Backlogs: maximum {drive.maxBacklogs}</Text>
            <FeedbackMessage message="Eligibility is checked against your verified profile by the server." tone="info" />
            {role === 'student' ? (
              <PrimaryButton title={duplicate ? 'Registered in this session' : 'Register for drive'} disabled={duplicate || !accessToken} onPress={async () => {
                try {
                  const result = await workflowApi.registerForDrive(accessToken!, drive.id);
                  if (result.registered) {
                    setRegistered(current => [...current, drive.id]);
                    setStatus(`Your application for ${drive.company} was saved to PostgreSQL.`);
                  } else {
                    setStatus(result.reason === 'already_registered' ? 'You are already registered for this drive.' : 'Registration was not completed.');
                  }
                } catch (error) {
                  setStatus(error instanceof Error ? error.message : 'Registration failed.');
                }
              }} />
            ) : (
              <PrimaryButton title="Open mock drive editor" onPress={() => setStatus(`Mock editor opened for ${drive.company}.`)} />
            )}
          </View>
        );
      }) : null}

      {role === 'fpc' && isVerificationModule ? verificationQueue.map(item => (
        <View key={item.userId} style={styles.card}>
          <Text style={styles.cardTitle}>{item.fullName}</Text>
          <Text style={styles.detail}>{item.usn} · {item.departmentCode} · CGPA {item.cgpa}</Text>
          <Text style={styles.detail}>Submitted: {new Date(item.submittedAt).toLocaleString('en-IN')}</Text>
          <PrimaryButton title="Approve verified profile" onPress={async () => {
            if (!accessToken) return;
            try {
              await workflowApi.reviewStudentVerification(accessToken, item.userId, 'verified');
              setVerificationQueue(current => current.filter(studentItem => studentItem.userId !== item.userId));
              setStatus(`Verified ${item.usn}.`);
            } catch (error) { setStatus(error instanceof Error ? error.message : 'Verification failed.'); }
          }} />
          <PrimaryButton title="Reject profile" onPress={async () => {
            if (!accessToken) return;
            try {
              await workflowApi.reviewStudentVerification(accessToken, item.userId, 'rejected', 'Please correct the submitted profile details.');
              setVerificationQueue(current => current.filter(studentItem => studentItem.userId !== item.userId));
              setStatus(`Rejected ${item.usn}; the student can correct and resubmit.`);
            } catch (error) { setStatus(error instanceof Error ? error.message : 'Review failed.'); }
          }} />
        </View>
      )) : null}

      {!isDriveModule && !isCompanyModule && !isProfileModule && !isResumeModule && !isOfferModule && !isOptOutModule && !isNotificationModule && role !== 'fpc'
        ? visibleStudents.map(item => (
          <View key={item.usn} style={styles.card}>
            <Text style={styles.cardTitle}>{item.name}</Text>
            <Text style={styles.detail}>{item.usn} · {item.department} · CGPA {item.cgpa}</Text>
            <Text style={styles.detail}>Verification: {item.verificationStatus}</Text>
            {isVerificationModule ? (
              <PrimaryButton title="Approve mock verification" onPress={() => setStatus(`Mock verification approved for ${item.name}.`)} />
            ) : (
              <PrimaryButton title="Open mock record" onPress={() => setStatus(`Mock record opened for ${item.name}.`)} />
            )}
          </View>
        )) : null}

      {isVerificationModule && role !== 'fpc' ? mockCorrections.map(correction => (
        <View key={correction.id} style={styles.card}>
          <Text style={styles.cardTitle}>Correction · {correction.studentName}</Text>
          <Text style={styles.detail}>{correction.reason}</Text>
          <PrimaryButton title="Approve mock correction" onPress={() => setStatus(`Mock correction approved for ${correction.studentName}.`)} />
        </View>
      )) : null}

      {/notice|announcement/.test(module) ? mockNotices.map(notice => (
        <View key={notice.id} style={styles.card}>
          <Text style={styles.cardTitle}>{notice.title}</Text>
          <Text style={styles.detail}>{notice.body}</Text>
          <Text style={styles.detail}>Audience: {notice.audience}</Text>
        </View>
      )) : null}

      {/reminder|notification audit|delivery/.test(module) ? (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Mock reminder policy</Text>
          <Text style={styles.detail}>Allowed reminders: 24h, 6h, 2h · Maximum: 0–3</Text>
          <PrimaryButton title={`Set mock reminder count: ${reminderCount}`} onPress={() => setReminderCount(current => (current + 1) % 4)} />
          {mockDeliveries.map(delivery => (
            <Text key={delivery.id} style={styles.detail}>{delivery.channel} · {delivery.subject} · {delivery.status}</Text>
          ))}
        </View>
      ) : null}

      {/report|export|analytics|overview|statistics/.test(module) ? (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Mock report</Text>
          <Text style={styles.detail}>Students: {mockStudents.length}</Text>
          <Text style={styles.detail}>Drives: {mockDrives.length}</Text>
          <Text style={styles.detail}>Open drives: {mockDrives.filter(item => item.status === 'Open').length}</Text>
          <Text style={styles.detail}>Pending corrections: {mockCorrections.filter(item => item.status === 'Pending').length}</Text>
          <PrimaryButton title="Share text report" onPress={() => exportText(`${module} report`, `GAT PPODAI mock report\nStudents: ${mockStudents.length}\nDrives: ${mockDrives.length}`)} />
        </View>
      ) : null}
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  back: { marginBottom: 10 },
  backText: { color: colors.navy, fontSize: 15, fontWeight: '700' },
  title: { color: colors.navy, fontSize: 26, fontWeight: '800' },
  subtitle: { color: colors.muted, fontSize: 13, marginBottom: 18, marginTop: 5 },
  card: { backgroundColor: colors.white, borderColor: colors.border, borderRadius: 14, borderWidth: 1, marginBottom: 16, padding: 16 },
  cardTitle: { color: colors.navy, fontSize: 17, fontWeight: '800', marginBottom: 10 },
  detail: { color: colors.text, fontSize: 14, lineHeight: 21, marginBottom: 6 },
  toggle: { borderColor: colors.border, borderRadius: 10, borderWidth: 1, marginBottom: 8, padding: 12 },
  toggleActive: { backgroundColor: colors.infoBackground, borderColor: colors.navy },
  toggleText: { color: colors.muted, fontWeight: '700' },
  toggleTextActive: { color: colors.navy },
});
