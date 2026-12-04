import {
  deleteAccount,
  deleteFailureReason,
  signIn,
  signInFailureReason,
  signOut,
  startAccount,
} from '../../src/services/account';
import { useAccountStore } from '../../src/state/accountStore';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

const mockGoogle = {
  configure: jest.fn(),
  hasPlayServices: jest.fn(async () => true),
  signIn: jest.fn(),
  signOut: jest.fn(async () => null),
  revokeAccess: jest.fn(async () => null),
};

jest.mock('@react-native-google-signin/google-signin', () => ({
  get GoogleSignin() {
    return mockGoogle;
  },
  statusCodes: {
    SIGN_IN_CANCELLED: '12501',
    IN_PROGRESS: 'IN_PROGRESS',
    PLAY_SERVICES_NOT_AVAILABLE: 'PLAY_SERVICES_NOT_AVAILABLE',
  },
  isErrorWithCode: (e: unknown) => typeof e === 'object' && e !== null && 'code' in e,
}));

interface MockUser {
  uid: string;
  displayName: string | null;
  email: string | null;
  photoURL: string | null;
}

const mockAuth: { currentUser: MockUser | null } = { currentUser: null };
const mockAuthApi = {
  signInWithCredential: jest.fn(),
  signOut: jest.fn(async () => {
    mockAuth.currentUser = null;
  }),
  listener: null as ((user: MockUser | null) => void) | null,
};

jest.mock('firebase/auth', () => ({
  GoogleAuthProvider: { credential: (token: string) => ({ token }) },
  signInWithCredential: (...args: unknown[]) => mockAuthApi.signInWithCredential(...args),
  signOut: () => mockAuthApi.signOut(),
  onAuthStateChanged: (_auth: unknown, listener: (user: MockUser | null) => void) => {
    mockAuthApi.listener = listener;
    return () => undefined;
  },
}));

const mockCallable = jest.fn();
jest.mock('firebase/functions', () => ({
  httpsCallable: (_functions: unknown, name: string) => (data: unknown) => mockCallable(name, data),
}));

const mockEnabled = { value: true };
jest.mock('../../src/services/firebase', () => ({
  getFirebase: () => (mockEnabled.value ? { auth: mockAuth, functions: {} } : null),
  googleWebClientId: () => 'web-client-id',
}));

const mockSync = {
  syncNow: jest.fn(async () => true),
  suspendCloudSync: jest.fn(async () => undefined),
  resumeCloudSync: jest.fn(),
  forgetBaseline: jest.fn(async (_uid: string) => undefined),
};
jest.mock('../../src/services/cloudSync', () => ({
  syncNow: () => mockSync.syncNow(),
  suspendCloudSync: () => mockSync.suspendCloudSync(),
  resumeCloudSync: () => mockSync.resumeCloudSync(),
  forgetBaseline: (uid: string) => mockSync.forgetBaseline(uid),
}));

const ADA: MockUser = { uid: 'u1', displayName: 'Ada L', email: 'ada@x.io', photoURL: null };

const codeError = (code: string, message = code): Error =>
  Object.assign(new Error(message), { code });

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  mockEnabled.value = true;
  mockAuth.currentUser = null;
  useAccountStore.setState({ status: 'guest', user: null, syncState: 'idle', lastSyncAt: null });
  mockAuthApi.signInWithCredential.mockImplementation(async () => {
    mockAuth.currentUser = ADA;
    return { user: ADA };
  });
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('signIn', () => {
  test('Google → Firebase credential → signed in, then pull and merge', async () => {
    mockGoogle.signIn.mockResolvedValue({ type: 'success', data: { idToken: 'tok' } });
    await expect(signIn()).resolves.toEqual({ ok: true });
    expect(mockGoogle.configure).toHaveBeenCalledWith({ webClientId: 'web-client-id' });
    expect(mockAuthApi.signInWithCredential).toHaveBeenCalledWith(mockAuth, { token: 'tok' });
    expect(useAccountStore.getState()).toMatchObject({ status: 'signedIn', user: ADA });
    expect(mockSync.syncNow).toHaveBeenCalledTimes(1);
  });

  test('cancel goes back to guest', async () => {
    mockGoogle.signIn.mockResolvedValue({ type: 'cancelled', data: null });
    await expect(signIn()).resolves.toEqual({ ok: false, reason: 'cancelled' });
    expect(useAccountStore.getState().status).toBe('guest');
    expect(mockSync.syncNow).not.toHaveBeenCalled();
  });

  test('missing Play Services and network errors get their reasons', async () => {
    mockGoogle.hasPlayServices.mockRejectedValueOnce(codeError('PLAY_SERVICES_NOT_AVAILABLE'));
    await expect(signIn()).resolves.toEqual({ ok: false, reason: 'noPlayServices' });
    mockGoogle.signIn.mockResolvedValue({ type: 'success', data: { idToken: 'tok' } });
    mockAuthApi.signInWithCredential.mockRejectedValueOnce(
      codeError('auth/network-request-failed'),
    );
    await expect(signIn()).resolves.toEqual({ ok: false, reason: 'network' });
    expect(useAccountStore.getState().status).toBe('guest');
  });

  test('disabled without Firebase', async () => {
    mockEnabled.value = false;
    await expect(signIn()).resolves.toEqual({ ok: false, reason: 'disabled' });
  });
});

describe('auth listener', () => {
  test('a restored session signs in; sign-out returns to guest', () => {
    startAccount();
    mockAuthApi.listener?.(ADA);
    expect(useAccountStore.getState()).toMatchObject({ status: 'signedIn', user: ADA });
    mockAuthApi.listener?.(null);
    expect(useAccountStore.getState()).toMatchObject({ status: 'guest', user: null });
  });
});

describe('signOut', () => {
  test('pushes once, then signs out of Firebase and Google; progress stays', async () => {
    mockAuth.currentUser = ADA;
    useAccountStore.setState({ status: 'signedIn', user: ADA, lastSyncAt: 5 });
    await signOut();
    expect(mockSync.syncNow).toHaveBeenCalledTimes(1);
    expect(mockAuthApi.signOut).toHaveBeenCalled();
    expect(useAccountStore.getState()).toMatchObject({
      status: 'guest',
      user: null,
      lastSyncAt: null,
    });
  });
});

describe('deleteAccount', () => {
  test('suspends sync, calls deleteMyAccount, forgets the baseline and signs out', async () => {
    mockAuth.currentUser = ADA;
    useAccountStore.setState({ status: 'signedIn', user: ADA });
    mockCallable.mockResolvedValue({ data: { ok: true } });
    await expect(deleteAccount()).resolves.toEqual({ ok: true });
    expect(mockSync.suspendCloudSync).toHaveBeenCalled();
    expect(mockCallable).toHaveBeenCalledWith('deleteMyAccount', undefined);
    expect(mockSync.forgetBaseline).toHaveBeenCalledWith('u1');
    expect(mockSync.syncNow).not.toHaveBeenCalled();
    expect(useAccountStore.getState().status).toBe('guest');
  });

  test('a failure resumes sync and keeps the account', async () => {
    mockAuth.currentUser = ADA;
    useAccountStore.setState({ status: 'signedIn', user: ADA });
    mockCallable.mockRejectedValue(codeError('functions/unavailable'));
    await expect(deleteAccount()).resolves.toEqual({ ok: false, reason: 'network' });
    expect(mockSync.resumeCloudSync).toHaveBeenCalled();
    expect(mockAuthApi.signOut).not.toHaveBeenCalled();
    expect(useAccountStore.getState().status).toBe('signedIn');
  });

  test('disabled without Firebase', async () => {
    mockEnabled.value = false;
    await expect(deleteAccount()).resolves.toEqual({ ok: false, reason: 'disabled' });
  });
});

describe('failure reasons', () => {
  test('sign-in', () => {
    expect(signInFailureReason(codeError('12501'))).toBe('cancelled');
    expect(signInFailureReason(codeError('7'))).toBe('network');
    expect(signInFailureReason(codeError('10'))).toBe('unknown');
    expect(signInFailureReason(new Error('x'))).toBe('unknown');
  });

  test('delete', () => {
    expect(deleteFailureReason(codeError('auth/requires-recent-login'))).toBe(
      'requiresRecentLogin',
    );
    expect(deleteFailureReason(codeError('functions/failed-precondition'))).toBe(
      'requiresRecentLogin',
    );
    expect(deleteFailureReason(codeError('functions/deadline-exceeded'))).toBe('network');
    expect(deleteFailureReason(codeError('functions/internal', 'internal'))).toBe('network');
    expect(deleteFailureReason(codeError('functions/internal', 'boom'))).toBe('unknown');
  });
});
