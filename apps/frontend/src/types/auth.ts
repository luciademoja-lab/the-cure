/** Età minima per iscriversi. */
export const MIN_AGE = 18;

export interface User {
  id: string;
  email: string;
  nickname: string;
  createdAt: Date;
  lastLoginAt: Date;
}

export interface AuthState {
  user: User | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  /** true finché non si sa se esiste una sessione salvata. */
  isInitializing: boolean;
}

export interface LoginCredentials {
  email: string;
  password: string;
  /** Token del controllo anti-bot (Cloudflare Turnstile), se attivo. */
  captchaToken?: string;
}

export interface RegisterData {
  email: string;
  password: string;
  /** Nome ed età si chiedono al primo accesso (come con Google): qui sono facoltativi. */
  nickname?: string;
  /** Serve solo a verificare la maggiore età: non viene salvata. */
  age?: number;
  gender?: 'male' | 'female' | 'other' | 'prefer-not-to-say';
  /** Codice di chi ha invitato questa persona (dal link ?ref=...). */
  referralCode?: string;
  captchaToken?: string;
}

export interface RegisterResult {
  /** true quando Supabase ha mandato una mail di conferma e non c'è ancora una sessione. */
  needsEmailConfirmation: boolean;
}

export interface AuthContextType extends AuthState {
  login: (credentials: LoginCredentials) => Promise<void>;
  register: (data: RegisterData) => Promise<RegisterResult>;
  logout: () => void;
  resetPassword: (email: string, captchaToken?: string) => Promise<void>;
  updatePassword: (password: string) => Promise<void>;
  signInWithGoogle: (referralCode?: string) => Promise<void>;
  /** Rimanda l'email con il pulsante di conferma dell'iscrizione. */
  resendConfirmation: (email: string, captchaToken?: string) => Promise<void>;
}

/** Errore di accesso o iscrizione con un codice da tradurre (auth.errors.<code>). */
export type AuthErrorCode =
  | 'invalid_credentials'
  | 'email_disposable'
  | 'banned'
  | 'email_not_confirmed'
  | 'user_already_exists'
  | 'weak_password'
  | 'rate_limit'
  | 'captcha'
  | 'generic';

export class AuthFlowError extends Error {
  constructor(public code: AuthErrorCode, message?: string) {
    super(message || code);
    this.name = 'AuthFlowError';
  }
}

/**
 * Le stesse regole della password impostate su Supabase:
 * almeno 8 caratteri, una minuscola, una maiuscola, un numero e un simbolo.
 */
export const PASSWORD_RULES = [
  { key: 'length', test: (p: string) => p.length >= 8 },
  { key: 'lower', test: (p: string) => /[a-z]/.test(p) },
  { key: 'upper', test: (p: string) => /[A-Z]/.test(p) },
  { key: 'digit', test: (p: string) => /[0-9]/.test(p) },
  { key: 'symbol', test: (p: string) => /[^A-Za-z0-9]/.test(p) },
] as const;
