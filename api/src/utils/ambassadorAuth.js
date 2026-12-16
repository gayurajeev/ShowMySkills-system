// reqUser comes exclusively from the session registry.
export function isVerifiedCampusAmbassador(reqUser) {
  return Boolean(reqUser?.id && reqUser.role === 'ambassador');
}
export function canManageLaunchpad(reqUser) {
  return Boolean(reqUser?.id && (reqUser.role === 'admin' || isVerifiedCampusAmbassador(reqUser)));
}
