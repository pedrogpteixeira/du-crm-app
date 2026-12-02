import type { MeoEnergiasContractTeam, MeoEnergiasContractTeamVisibility, MeoHistoricalAssignment } from '../services/meo-energias-contract';
import type { UserTeam } from '../services/user';

export function meoContractWritePayload<T extends object>(payload: T): Omit<T, keyof MeoHistoricalAssignment> {
  const { unassignedHistoricalUser: _flag, historicalAssigneeName: _name, ...changes } =
    payload as T & MeoHistoricalAssignment;
  return changes;
}

type AssignmentResult =
  | { valid: true; patch: { userId?: string; teams?: MeoEnergiasContractTeamVisibility[] } }
  | { valid: false; message: string };

/** No assignment changes are sent unless the historical contract has a valid new responsible user. */
export function buildMeoHistoricalAssignmentPatch(
  unassigned: boolean,
  userId: string,
  teamId: string,
  availableTeams: readonly UserTeam[],
  original: readonly MeoEnergiasContractTeam[],
  requiredIds: readonly string[],
): AssignmentResult {
  if (!userId && !teamId) return { valid: true, patch: {} };
  if (!unassigned || !userId) {
    return { valid: false, message: 'Selecione um responsável válido antes de alterar as equipas.' };
  }
  const team = availableTeams.find(item => item.id === teamId && item.active !== false);
  if (!team || !Number.isInteger(team.positionIndex) || Number(team.positionIndex) < 0) {
    return { valid: false, message: 'Selecione uma equipa ativa do utilizador atribuído.' };
  }
  const teams: MeoEnergiasContractTeamVisibility[] = [
    { teamId: team.id, minimumPositionIndex: Number(team.positionIndex) },
  ];
  for (const id of new Set(requiredIds)) {
    if (id && id !== team.id) teams.push({ teamId: id, minimumPositionIndex: 0 });
  }
  const unchanged = original.length === teams.length && teams.every(item => original.some(current =>
    (current.teamId || current.id) === item.teamId && current.minimumPositionIndex === item.minimumPositionIndex));
  return { valid: true, patch: { userId, ...(unchanged ? {} : { teams }) } };
}
