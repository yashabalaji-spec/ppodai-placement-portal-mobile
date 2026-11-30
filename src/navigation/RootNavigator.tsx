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
import { RoleWorkspaceScreen } from '../screens/workspace/RoleWorkspaceScreen';
import { ModuleScreen } from '../screens/workspace/ModuleScreen';
import type { RootStackParamList } from '../types/navigation';

const Stack = createNativeStackNavigator<RootStackParamList>();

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
          <Stack.Screen name="RoleWorkspace" component={RoleWorkspaceScreen} />
          <Stack.Screen name="Module" component={ModuleScreen} />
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
