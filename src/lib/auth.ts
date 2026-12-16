import NextAuth, { CredentialsSignin } from 'next-auth';
import Credentials from 'next-auth/providers/credentials';
import bcrypt from 'bcryptjs';
import { randomBytes } from 'node:crypto';
import { authConfig } from './auth.config';
import { connectDB } from './db';
import { User } from '@/models/User';
import { loginSchema } from '@/schemas/auth';
import { checkRateLimit } from './rate-limit';
import { checkSecondStep } from './two-factor';

/** Too many tries from this address or for this name: the login page says "wait", not "wrong password". */
class LoginRateLimited extends CredentialsSignin {
  code = 'rate_limited';
}
/** Right password, two-step sign-in on: the page asks for the code (roadmap #39). */
class SecondStepNeeded extends CredentialsSignin {
  code = 'totp';
}
class SecondStepWrong extends CredentialsSignin {
  code = 'totp_wrong';
}

const dummyHash = bcrypt.hash(randomBytes(32).toString('hex'), 12);

const providers = [
  Credentials({
    credentials: { identifier: {}, password: {}, code: {} },
    async authorize(credentials) {
      const parsed = loginSchema.safeParse(credentials);
      if (!parsed.success) return null;
      await connectDB();
      const identifier = parsed.data.identifier.toLowerCase();
      if (!(await checkRateLimit('login-ip', 20)) || !(await checkRateLimit(`login:${identifier}`, 8)))
        throw new LoginRateLimited();
      /* Email, own phone, or the centre-issued loginId (student ID) when neither contact is available. */
      const user = await User.findOne({
        $or: [{ email: identifier }, { phone: identifier }, { loginId: identifier }],
        active: true,
      })
        .select('+passwordHash +twoFactor.secret +twoFactor.backupHashes')
        .lean();
      const matches = await bcrypt.compare(parsed.data.password, user?.passwordHash || (await dummyHash));
      if (!user || !matches) return null;
      if (user.twoFactor?.enabled) {
        if (!parsed.data.code) throw new SecondStepNeeded();
        if (!(await checkSecondStep(String(user._id), user.twoFactor, parsed.data.code))) throw new SecondStepWrong();
      }
      return {
        id: String(user._id),
        name: user.name,
        email: user.email,
        role: user.role,
        sessionVersion: user.sessionVersion ?? 0,
        mustChangePassword: user.mustChangePassword === true,
      };
    },
  }),
];

export const { handlers, auth, signIn, signOut } = NextAuth({
  ...authConfig,
  secret: process.env.NEXTAUTH_SECRET,
  providers,
});
