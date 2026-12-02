import { buildMeoHistoricalAssignmentPatch, meoContractWritePayload } from './meo-historical-assignment';
import type { MeoEnergiasContractTeam } from '../services/meo-energias-contract';
import type { UserTeam } from '../services/user';

const memberships: UserTeam[] = [{ id: 'team-a', name: 'A', positionIndex: 2, active: true }];
const original: MeoEnergiasContractTeam[] = [
  { id: 'team-a', name: 'A', registrationNumber: null, minimumPositionIndex: 2 },
  { id: 'crm', name: 'CRM', registrationNumber: null, minimumPositionIndex: 0 },
  { id: 'du', name: 'DU', registrationNumber: null, minimumPositionIndex: 0 },
];
const required = ['crm', 'du'];

describe('MEO historical assignment', () => {
  it('omits unchanged assignments even without an assignable user catalogue', () => {
    expect(buildMeoHistoricalAssignmentPatch(true, '', '', [], original, required)).toEqual({ valid: true, patch: {} });
  });
  it('does not change normal contracts through the historical exception', () => {
    expect(buildMeoHistoricalAssignmentPatch(false, 'user', 'team-a', memberships, original, required).valid).toBeFalse();
  });
  it('rejects team changes without a responsible user', () => {
    expect(buildMeoHistoricalAssignmentPatch(true, '', 'team-a', memberships, original, required).valid).toBeFalse();
  });
  it('rejects non-member teams, inactive teams and invalid positions', () => {
    expect(buildMeoHistoricalAssignmentPatch(true, 'user', 'other', memberships, original, required).valid).toBeFalse();
    expect(buildMeoHistoricalAssignmentPatch(true, 'user', 'team-a', [{ ...memberships[0], active: false }], original, required).valid).toBeFalse();
    expect(buildMeoHistoricalAssignmentPatch(true, 'user', 'team-a', [{ ...memberships[0], positionIndex: -1 }], original, required).valid).toBeFalse();
  });
  it('only sends userId when existing team visibility is unchanged', () => {
    expect(buildMeoHistoricalAssignmentPatch(true, 'user', 'team-a', memberships, [...original].reverse(), required)).toEqual({ valid: true, patch: { userId: 'user' } });
  });
  it('sends the selected team and required teams when visibility changes', () => {
    expect(buildMeoHistoricalAssignmentPatch(true, 'user', 'team-b', [{ id: 'team-b', name: 'B', positionIndex: 0 }], original, required)).toEqual({ valid: true, patch: { userId: 'user', teams: [
      { teamId: 'team-b', minimumPositionIndex: 0 }, { teamId: 'crm', minimumPositionIndex: 0 }, { teamId: 'du', minimumPositionIndex: 0 },
    ] } });
  });
  it('strips backend-managed fields without altering the original object or assignment', () => {
    const source = { unassignedHistoricalUser: true, historicalAssigneeName: 'Historical', userId: 'user', teams: [] };
    expect(meoContractWritePayload(source)).toEqual({ userId: 'user', teams: [] });
    expect(source.unassignedHistoricalUser).toBeTrue();
  });
});
