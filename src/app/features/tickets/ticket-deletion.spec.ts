import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injector } from '@angular/core';
import { of, Subject, throwError } from 'rxjs';
import { Auth } from '../../core/services/auth';
import { isTicketDeletionAdminRole, TicketService } from '../../core/services/ticket';
import { TicketDetail } from './ticket-detail/ticket-detail';
import { Tickets } from './tickets/tickets';

function detailHarness(role = 'Super Admin') {
  const user = { id: 'usr_admin', active: true, role };
  const pending = new Subject<{ message: string }>();
  const router = { navigate: jasmine.createSpy().and.resolveTo(true) };
  const toast = { success: jasmine.createSpy(), info: jasmine.createSpy(), error: jasmine.createSpy() };
  const deleteTicket = jasmine.createSpy().and.returnValue(pending);
  const component = Object.assign(Object.create(TicketDetail.prototype), {
    auth: { getCurrentUser: () => user },
    router, toast,
    destroyRef: { destroyed: false, onDestroy: () => () => {} },
    ticketService: { deleteTicket },
    currentUserId: user.id,
    ticketId: 'tkt_test',
    ticket: { id: 'tkt_test', estadoContrato: 'Ativo' },
    deletingAttachmentFileNames: new Set<string>(),
    showDeleteTicketConfirm: false,
    isDeletingTicket: false,
    canEditTicket: false,
    isEditing: false,
    showError: jasmine.createSpy(),
  }) as TicketDetail;
  return { component, user, router, toast, deleteTicket, pending };
}

describe('Super Admin ticket deletion', () => {
  it('recognizes the final role position only', () => {
    for (const role of ['Super Admin', 'Equipa - Super Admin', ' SUPER ADMIN ']) {
      expect(isTicketDeletionAdminRole(role)).toBeTrue();
    }
    for (const role of ['Admin', 'DU - Backoffice', 'Comercial', 'Super Admin - Comercial', 'Not Super Admin', null]) {
      expect(isTicketDeletionAdminRole(role)).toBeFalse();
    }
  });

  it('allows a Super Admin to delete a read-only ticket only after explicit confirmation', () => {
    const s = detailHarness();
    expect(s.component.canDeleteTicket).toBeTrue();
    s.component.confirmDeleteTicket();
    expect(s.deleteTicket).not.toHaveBeenCalled();
    s.component.requestDeleteTicket();
    expect(s.component.showDeleteTicketConfirm).toBeTrue();
    s.component.confirmDeleteTicket();
    s.component.confirmDeleteTicket();
    expect(s.deleteTicket).toHaveBeenCalledOnceWith('tkt_test');
    expect(s.component.isDeletingTicket).toBeTrue();
    expect(s.router.navigate).not.toHaveBeenCalled();
    s.component.cancelDeleteTicket();
    expect(s.component.showDeleteTicketConfirm).toBeTrue();
    s.pending.next({ message: 'Eliminado' });
    s.pending.complete();
    expect(s.component.ticket).toBeNull();
    expect(s.component.showDeleteTicketConfirm).toBeFalse();
    expect(s.router.navigate).toHaveBeenCalledWith(['/home/tickets'], { replaceUrl: true });
    expect(s.toast.success).toHaveBeenCalled();
  });

  it('denies access to other roles and rechecks authorization when confirming', () => {
    const s = detailHarness('DU - Backoffice');
    expect(s.component.canDeleteTicket).toBeFalse();
    s.component.requestDeleteTicket();
    s.component.confirmDeleteTicket();
    expect(s.deleteTicket).not.toHaveBeenCalled();
    s.user.role = 'Super Admin';
    s.component.requestDeleteTicket();
    s.user.role = 'Comercial';
    s.component.confirmDeleteTicket();
    expect(s.deleteTicket).not.toHaveBeenCalled();
  });

  it('leaves the ticket open and reports a failed deletion', () => {
    const s = detailHarness();
    s.deleteTicket.and.returnValue(throwError(() => new HttpErrorResponse({ status: 403, error: { message: 'Sem permissão' } })));
    s.component.requestDeleteTicket();
    s.component.confirmDeleteTicket();
    expect(s.component.isDeletingTicket).toBeFalse();
    expect(s.component.ticket).not.toBeNull();
    expect((s.component as any).showError).toHaveBeenCalledWith('Sem permissão');
    expect(s.router.navigate).not.toHaveBeenCalled();
  });

  it('sends an HTTP DELETE to the exact ticket endpoint', () => {
    const del = jasmine.createSpy().and.returnValue(of({ message: 'OK' }));
    const injector = Injector.create({ providers: [TicketService,
      { provide: Auth, useValue: {} },
      { provide: HttpClient, useValue: { delete: del } },
    ] });
    try {
      injector.get(TicketService).deleteTicket('tkt_test').subscribe();
      expect(del).toHaveBeenCalledOnceWith(jasmine.stringMatching(/\/api\/tickets\/tkt_test$/));
    } finally { injector.destroy(); }
  });

  it('removes a deleted ticket from the list and rejects late socket upserts', () => {
    const list = Object.assign(Object.create(Tickets.prototype), {
      currentUserId: 'usr_test', hasLoadedTickets: true,
      deletedTicketIds: new Set<string>(),
      tickets: [{ id: 'tkt_test' }, { id: 'tkt_keep' }],
      refreshDerivedTicketState: jasmine.createSpy(),
    });
    list.handleTicketSocketEvent('deleted', { ticketId: 'tkt_test' });
    list.upsertTicket({ id: 'tkt_test' });
    list.handleTicketSocketEvent('updated', { ticketId: 'tkt_test' });
    expect(list.tickets.map((ticket: { id: string }) => ticket.id)).toEqual(['tkt_keep']);
    expect(list.refreshDerivedTicketState).toHaveBeenCalledTimes(1);
  });

  it('closes the detail when another administrator deletes the ticket', () => {
    const s = detailHarness();
    s.component.requestDeleteTicket();
    (s.component as any).handleTicketDeleted({ ticketId: 'tkt_test' });
    expect(s.component.ticket).toBeNull();
    expect(s.component.showDeleteTicketConfirm).toBeFalse();
    expect(s.router.navigate).toHaveBeenCalled();
  });
});
