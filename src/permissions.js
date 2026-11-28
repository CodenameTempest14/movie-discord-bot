// Who may use /addmovie, /watched and /unwatched: server administrators, or members with one of the roles chosen in /setup.
function canManageMovies({ isAdministrator, memberRoleIds, allowedRoleIds }) {
  if (isAdministrator) return true;
  return memberRoleIds.some((id) => allowedRoleIds.includes(id));
}

// Who may end a movie night poll early: server administrators, or members with the FIRST role chosen in /setup (role1).
// The second role (role2) may vote and start polls, but not end them (owner's decision).
function canEndPoll({ isAdministrator, memberRoleIds, allowedRoleIds }) {
  if (isAdministrator) return true;
  const endRoleId = allowedRoleIds[0];
  return endRoleId !== undefined && memberRoleIds.includes(endRoleId);
}

module.exports = { canManageMovies, canEndPoll };
