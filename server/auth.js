import { randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { Router } from 'express';
import { departments } from '../shared/civic.js';
import { demoAccounts } from './seed.js';

const sessionCookie = 'fmc_session';
const sessionAge = 8 * 60 * 60;

export function publicUser(user) {
  const { _id: id, name, email, role, department, active, createdAt } = user;
  return { id, name, email, role, department, active, createdAt };
}

export function createAuth({ users, secret, demoMode, secureCookie, onAccountChanged }) {
  const router = Router();
  const cookieOptions = { httpOnly: true, sameSite: 'strict', secure: secureCookie, path: '/' };
  const recentAttempts = new Map();

  async function userFromCookie(header = '') {
    const cookie = header.split(';').map((part) => part.trim()).find((part) => part.startsWith(sessionCookie + '='));
    if (!cookie) return null;
    let session;
    try {
      session = jwt.verify(cookie.slice(sessionCookie.length + 1), secret, {
        algorithms: ['HS256'], issuer: 'fix-my-city', audience: 'city-desk',
      });
    } catch {
      return null;
    }
    const user = await users.findOne({ _id: session.sub, active: true });
    return user ? { ...user, sessionExpires: session.exp * 1000 } : null;
  }

  async function requireUser(req, res, next) {
    const user = await userFromCookie(req.headers.cookie);
    if (!user) return res.status(401).json({ message: 'Please sign in to continue.' });
    req.user = user;
    next();
  }

  function allowRoles(...roles) {
    return (req, res, next) => {
      if (!roles.includes(req.user.role)) return res.status(403).json({ message: 'Your account cannot perform this action.' });
      next();
    };
  }

  function issueSession(res, user) {
    const token = jwt.sign({}, secret, {
      subject: user._id, expiresIn: sessionAge, issuer: 'fix-my-city', audience: 'city-desk',
    });
    res.cookie(sessionCookie, token, { ...cookieOptions, maxAge: sessionAge * 1000 });
    return res.json({ user: publicUser(user) });
  }

  function limitAuthAttempts(req, res, next) {
    const now = Date.now();
    for (const [key, attempt] of recentAttempts) {
      if (attempt.expires <= now) recentAttempts.delete(key);
    }
    const attempt = recentAttempts.get(req.ip) || { count: 0, expires: now + 10 * 60 * 1000 };
    if (attempt.count >= 30) return res.status(429).json({ message: 'Too many attempts. Try again in a few minutes.' });
    attempt.count += 1;
    recentAttempts.set(req.ip, attempt);
    next();
  }

  router.get('/demo', (_req, res) => {
    res.json({ accounts: demoMode ? demoAccounts.filter(({ _id }) => _id !== 'demo-neighbor').map(publicUser) : [] });
  });

  router.get('/me', requireUser, (req, res) => res.json({ user: publicUser(req.user) }));

  router.post('/register', limitAuthAttempts, async (req, res) => {
    const name = string(req.body?.name);
    const email = string(req.body?.email).toLowerCase();
    const password = req.body?.password;
    if (name.length < 2 || name.length > 80) return res.status(400).json({ message: 'Enter a name between 2 and 80 characters.' });
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
      return res.status(400).json({ message: 'Enter a valid email address.' });
    }
    if (typeof password !== 'string' || password.length < 8 || Buffer.byteLength(password) > 72) {
      return res.status(400).json({ message: 'Use a password of at least 8 characters and at most 72 bytes.' });
    }
    const user = {
      _id: randomUUID(), name, email, role: 'citizen', department: '', active: true,
      passwordHash: await bcrypt.hash(password, 12), createdAt: new Date(),
    };
    try {
      await users.insertOne(user);
    } catch (error) {
      if (error.code === 11000) return res.status(409).json({ message: 'An account already uses that email.' });
      throw error;
    }
    return issueSession(res.status(201), user);
  });

  router.post('/login', limitAuthAttempts, async (req, res) => {
    const email = string(req.body?.email).toLowerCase();
    const password = req.body?.password;
    const user = await users.findOne({ email, active: true });
    if (!user || typeof password !== 'string' || Buffer.byteLength(password) > 72 || !await bcrypt.compare(password, user.passwordHash)) {
      return res.status(401).json({ message: 'The email or password is incorrect.' });
    }
    issueSession(res, user);
  });

  router.post('/logout', (_req, res) => {
    res.clearCookie(sessionCookie, cookieOptions).status(204).end();
  });

  router.get('/users', requireUser, allowRoles('admin'), async (_req, res) => {
    const accounts = await users.find({}, { projection: { passwordHash: 0 } }).sort({ createdAt: -1 }).toArray();
    res.json({ users: accounts.map(publicUser) });
  });

  router.patch('/users/:id', requireUser, allowRoles('admin'), async (req, res) => {
    const user = await users.findOne({ _id: req.params.id });
    if (!user) return res.status(404).json({ message: 'Account not found.' });
    if (user.role === 'admin') return res.status(403).json({ message: 'Administrator accounts are managed through server configuration.' });
    const { role, department, active } = req.body || {};
    if (!['citizen', 'department'].includes(role) || typeof active !== 'boolean' ||
        (role === 'department' && !Object.hasOwn(departments, department))) {
      return res.status(400).json({ message: 'Choose a valid role and department.' });
    }
    const updated = await users.findOneAndUpdate(
      { _id: user._id },
      { $set: { role, active, department: role === 'department' ? department : '' } },
      { returnDocument: 'after' },
    );
    onAccountChanged(user._id);
    res.json({ user: publicUser(updated) });
  });

  return { router, requireUser, allowRoles, userFromCookie };
}

function string(value) {
  return typeof value === 'string' ? value.trim() : '';
}
