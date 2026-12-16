export const PEOPLE_GUEST_LOGIN_PATH = "/login";

export function isPeopleGuest(accessToken) {
  return !String(accessToken || "").trim();
}

export function getPeopleGuestModalContent(action, candidateName = "") {
  const normalized = String(action || "").trim().toLowerCase();
  const cleanName = typeof candidateName === "string" ? candidateName.trim() : "";
  const possessive = cleanName ? `${cleanName}'s` : "this";

  switch (normalized) {
    case "chat":
      return {
        action: "chat",
        title: "Log in to start a chat",
        message: `Sign in to your ShowMySkills account to message ${cleanName || "student innovators"} directly.`,
        loginLabel: "Log In",
        loginPath: PEOPLE_GUEST_LOGIN_PATH,
      };
    case "portfolio":
      return {
        action: "portfolio",
        title: "Log in to view portfolio",
        message: `Sign in to explore ${possessive} verified skills, projects, and full portfolio.`,
        loginLabel: "Log In",
        loginPath: PEOPLE_GUEST_LOGIN_PATH,
      };
    case "star":
      return {
        action: "star",
        title: "Log in to star profiles",
        message: `Sign in to give a star and bookmark ${cleanName || "talented innovators"}.`,
        loginLabel: "Log In",
        loginPath: PEOPLE_GUEST_LOGIN_PATH,
      };
    default:
      return {
        action: normalized || "profile",
        title: "Log in to interact with profiles",
        message: `Sign in to your ShowMySkills account to view ${possessive} full profile and connect.`,
        loginLabel: "Log In",
        loginPath: PEOPLE_GUEST_LOGIN_PATH,
      };
  }
}

export function resolvePeopleGuestAction({
  accessToken,
  action,
  candidateName = "",
  onRequireLogin,
} = {}) {
  if (!isPeopleGuest(accessToken)) {
    return { blocked: false, modalContent: null };
  }
  const modalContent = getPeopleGuestModalContent(action, candidateName);
  if (typeof onRequireLogin === "function") {
    onRequireLogin(modalContent);
  }
  return { blocked: true, modalContent };
}
