import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useAuth } from '../auth/AuthContext';
import { ForgotPasswordScreen } from '../screens/auth/ForgotPasswordScreen';
import { LoginScreen } from '../screens/auth/LoginScreen';
import {
  SessionRestoreErrorScreen,
  SessionRestoreScreen,
} from '../screens/auth/SessionRestoreScreen';
import { ResetPasswordScreen } from '../screens/auth/ResetPasswordScreen';
import { BackendDiagnosticsScreen } from '../screens/dev/BackendDiagnosticsScreen';
import { RoleWorkspaceScreen as WorkflowWorkspaceScreen } from '../screens/role/RoleWorkspaceScreen';
import type { RootStackParamList } from '../types/navigation';

const Stack = createNativeStackNavigator<RootStackParamList>();

function AuthenticatedWorkspace() {
  return <WorkflowWorkspaceScreen />;
}

export function RootNavigator() {
  const { status } = useAuth();

  return (
    <Stack.Navigator screenOptions={{ headerShown: false }}>
      {status === 'restoring' ? (
        <Stack.Screen
          name="SessionRestoring"
          component={SessionRestoreScreen}
        />
      ) : status === 'restore-error' ? (
        <Stack.Screen
          name="SessionRestoreError"
          component={SessionRestoreErrorScreen}
        />
      ) : status === 'signed-in' ? (
        <>
          <Stack.Screen name="RoleWorkspace" component={AuthenticatedWorkspace} />
          <Stack.Screen name="AdminWorkspace" component={AuthenticatedWorkspace} />
          <Stack.Screen name="FacultyManagementWorkspace" component={AuthenticatedWorkspace} />
          <Stack.Screen name="PrincipalWorkspace" component={AuthenticatedWorkspace} />
          <Stack.Screen name="PlacementDeanWorkspace" component={AuthenticatedWorkspace} />
          <Stack.Screen name="HODWorkspace" component={AuthenticatedWorkspace} />
          <Stack.Screen name="PCCWorkspace" component={AuthenticatedWorkspace} />
          <Stack.Screen name="FPCWorkspace" component={AuthenticatedWorkspace} />
          <Stack.Screen name="SPCWorkspace" component={AuthenticatedWorkspace} />
          <Stack.Screen name="StudentWorkspace" component={AuthenticatedWorkspace} />
          <Stack.Screen name="HRWorkspace" component={AuthenticatedWorkspace} />
        </>
      ) : (
        <>
          <Stack.Screen name="Login" component={LoginScreen} />
          <Stack.Screen
            name="ForgotPassword"
            component={ForgotPasswordScreen}
          />
          <Stack.Screen
            name="ResetPassword"
            component={ResetPasswordScreen}
          />
          {__DEV__ ? (
            <Stack.Screen
              name="BackendDiagnostics"
              component={BackendDiagnosticsScreen}
            />
          ) : null}
        </>
      )}
    </Stack.Navigator>
  );
}
