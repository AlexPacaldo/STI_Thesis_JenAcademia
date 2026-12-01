import crypto from 'crypto';

export function createStudentTemporaryPassword() {
  return crypto.randomBytes(18).toString('base64url');
}

export function studentSetupRouteAllowed({ userId, passwordChanged, method, path }) {
  const ownPath = `/api/users/${userId}`;
  if (method === 'GET' && path === ownPath) return true;
  if (method === 'PUT' && path === `${ownPath}/password`) return true;
  if (method === 'PUT' && path === `${ownPath}/initial-password` && !passwordChanged) return true;
  if (!passwordChanged) return false;
  return (method === 'POST' && [`${ownPath}/student-setup`, `${ownPath}/profile-picture`, `${ownPath}/line/link-code`].includes(path)) ||
    (method === 'GET' && path === `${ownPath}/line`);
}
