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
import { DemoRoleWorkspaceScreen } from '../screens/role/RoleWorkspaceScreen';
import { RoleWorkspaceScreen } from '../screens/workspace/RoleWorkspaceScreen';
import { ModuleScreen } from '../screens/workspace/ModuleScreen';
import type { RootStackParamList } from '../types/navigation';

const Stack = createNativeStackNavigator<RootStackParamList>();

export function RootNavigator() {
  const { status, isDemoSession } = useAuth();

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
        isDemoSession ? (
          <Stack.Screen name="DemoRoleWorkspace" component={DemoRoleWorkspaceScreen} />
        ) : (
          <>
            <Stack.Screen name="RoleWorkspace" component={RoleWorkspaceScreen} />
            <Stack.Screen name="AdminWorkspace" component={RoleWorkspaceScreen} />
            <Stack.Screen name="FacultyManagementWorkspace" component={RoleWorkspaceScreen} />
            <Stack.Screen name="PrincipalWorkspace" component={RoleWorkspaceScreen} />
            <Stack.Screen name="PlacementDeanWorkspace" component={RoleWorkspaceScreen} />
            <Stack.Screen name="HODWorkspace" component={RoleWorkspaceScreen} />
            <Stack.Screen name="PCCWorkspace" component={RoleWorkspaceScreen} />
            <Stack.Screen name="FPCWorkspace" component={RoleWorkspaceScreen} />
            <Stack.Screen name="SPCWorkspace" component={RoleWorkspaceScreen} />
            <Stack.Screen name="StudentWorkspace" component={RoleWorkspaceScreen} />
            <Stack.Screen name="HRWorkspace" component={RoleWorkspaceScreen} />
            <Stack.Screen name="Module" component={ModuleScreen} />
          </>
        )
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
