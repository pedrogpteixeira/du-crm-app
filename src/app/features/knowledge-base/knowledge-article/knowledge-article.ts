import { AttachmentRenameButton } from '../../../shared/components/attachment-rename-button/attachment-rename-button';
import { LoadingSkeleton } from '../../../shared/components/loading-skeleton/loading-skeleton';
import { CommonModule } from '@angular/common';
import { Component, OnInit, inject, ChangeDetectionStrategy } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';

import {
  KnowledgeArticle as KnowledgeArticleModel,
  KnowledgeAttachment,
  KnowledgeBaseService,
} from '../../../core/services/knowledge-base';

import { Company, CompanyService } from '../../../core/services/company';

import { environment } from '../../../../environments/environment';
import { Auth } from '../../../core/services/auth';
import { FileAccessService } from '../../../core/services/file-access';
import { DocumentPreviewService } from '../../../core/services/document-preview';

import { VisibleAttachmentsPipe } from '../../../shared/pipes/visible-attachments.pipe';
@Component({
  selector: 'app-knowledge-article',
  imports: [AttachmentRenameButton, LoadingSkeleton, CommonModule, RouterLink, FormsModule, VisibleAttachmentsPipe],
  templateUrl: './knowledge-article.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './knowledge-article.scss',
})
export class KnowledgeArticle implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly knowledgeBaseService = inject(KnowledgeBaseService);
  private readonly router = inject(Router);
  private readonly companyService = inject(CompanyService);
  private readonly auth = inject(Auth);
  private readonly fileAccess = inject(FileAccessService);
  private readonly documentPreview = inject(DocumentPreviewService);

  readonly apiUrl = environment.apiUrl;

  articleId: string | null = null;
  article: KnowledgeArticleModel | null = null;

  folderId: string | null = null;
  folderName = 'Base de Conhecimento';
  articleName = 'Artigo';

  selectedFiles: File[] = [];
  companies: Company[] = [];

  isLoading = false;
  isDeleting = false;
  isEditing = false;
  isSaving = false;
  isDraggingFiles = false;
  isUploadingAttachments = false;
  canManageKnowledgeBase = false;
  canDeleteKnowledgeBase = false;

  deletingAttachmentFileName: string | null = null;

  errorMessage = '';

  editableArticle = {
    name: '',
    supplier: '',
    status: 'campaign_active',
    message: '',
  };

  ngOnInit(): void {
    this.initializePermissions();

    this.route.paramMap.subscribe((params) => {
      this.articleId = params.get('id');

      this.folderId = this.route.snapshot.queryParamMap.get('folderId');
      this.folderName =
        this.route.snapshot.queryParamMap.get('folderName') || 'Base de Conhecimento';

      if (this.articleId) {
        this.loadArticle(this.articleId);
      }

      this.loadCompanies();
    });
  }

  private initializePermissions(): void {
    const currentUser = this.auth.getCurrentUser();

    const role = currentUser?.role ?? '';

    this.canDeleteKnowledgeBase = role.toLowerCase().includes('super admin');
    this.canManageKnowledgeBase = this.canDeleteKnowledgeBase || role === 'DU - Backoffice';
  }

  private ensureCanManageKnowledgeBase(): boolean {
    if (this.canManageKnowledgeBase) {
      return true;
    }

    this.errorMessage = 'Não tens permissão para realizar esta operação.';

    return false;
  }

  loadArticle(articleId: string): void {
    this.isLoading = true;
    this.errorMessage = '';

    this.knowledgeBaseService.getArticle(articleId).subscribe({
      next: (article) => {
        this.article = article;
        this.articleName = article.name;

        this.editableArticle = {
          name: article.name,
          supplier: article.supplier,
          status: article.status,
          message: article.message,
        };
      },
      error: () => {
        this.errorMessage = 'Não foi possível carregar o artigo.';
      },
      complete: () => {
        this.isLoading = false;
      },
    });
  }

  loadCompanies(): void {
    this.companyService.getCompanies().subscribe({
      next: (companies) => {
        this.companies = companies;
      },
    });
  }

  startEditing(): void {
    if (!this.ensureCanManageKnowledgeBase()) {
      return;
    }

    if (!this.article) {
      return;
    }

    this.isEditing = true;

    this.editableArticle = {
      name: this.article.name,
      supplier: this.article.supplier,
      status: this.article.status,
      message: this.article.message,
    };
  }

  cancelEditing(): void {
    if (!this.article) {
      return;
    }

    this.isEditing = false;
    this.selectedFiles = [];
    this.isDraggingFiles = false;

    this.editableArticle = {
      name: this.article.name,
      supplier: this.article.supplier,
      status: this.article.status,
      message: this.article.message,
    };
  }

  saveArticle(): void {
    if (!this.ensureCanManageKnowledgeBase()) {
      return;
    }

    if (!this.article?.id) {
      return;
    }

    if (!this.hasArticleChanges()) {
      this.isEditing = false;
      return;
    }

    this.isSaving = true;
    this.errorMessage = '';

    this.knowledgeBaseService
      .updateArticle(this.article.id, {
        name: this.editableArticle.name.trim(),
        supplier: this.editableArticle.supplier.trim(),
        status: this.editableArticle.status,
        message: this.editableArticle.message.trim(),
      })
      .subscribe({
        next: (updatedArticle) => {
          this.article = updatedArticle;
          this.articleName = updatedArticle.name;

          this.editableArticle = {
            name: updatedArticle.name,
            supplier: updatedArticle.supplier,
            status: updatedArticle.status,
            message: updatedArticle.message,
          };

          this.isEditing = false;
        },
        error: () => {
          this.errorMessage = 'Não foi possível atualizar o artigo.';
        },
        complete: () => {
          this.isSaving = false;
        },
      });
  }

  deleteArticle(): void {
    if (!this.canDeleteKnowledgeBase) {
      return;
    }

    if (!this.article?.id) {
      return;
    }

    const confirmed = confirm(
      `Tens a certeza que pretendes eliminar o artigo "${this.article.name}"?`,
    );

    if (!confirmed) {
      return;
    }

    this.isDeleting = true;
    this.errorMessage = '';

    this.knowledgeBaseService.deleteArticle(this.article.id).subscribe({
      next: () => {
        if (!this.article?.folderId) {
          this.router.navigate(['/home/knowledge-base']);
          return;
        }

        this.router.navigate(['/home/knowledge-base/folders', this.article.folderId]);
      },
      error: () => {
        this.errorMessage = 'Não foi possível eliminar o artigo.';
      },
      complete: () => {
        this.isDeleting = false;
      },
    });
  }

  deleteAttachment(fileName: string): void {
    if (!this.canDeleteKnowledgeBase) {
      return;
    }

    if (!this.article?.id || !this.isEditing) {
      return;
    }

    const confirmed = confirm('Tens a certeza que queres eliminar este anexo?');

    if (!confirmed) {
      return;
    }

    this.deletingAttachmentFileName = fileName;
    this.errorMessage = '';

    this.knowledgeBaseService.deleteArticleAttachment(this.article.id, fileName).subscribe({
      next: (updatedArticle) => {
        this.article = updatedArticle;
      },
      error: () => {
        this.errorMessage = 'Não foi possível eliminar o anexo.';
      },
      complete: () => {
        this.deletingAttachmentFileName = null;
      },
    });
  }

  canPreviewAttachment(attachment: KnowledgeAttachment): boolean {
    return this.documentPreview.canPreview(attachment);
  }

  previewAttachment(attachment: KnowledgeAttachment): void {
    if (!this.article?.id) {
      return;
    }

    this.documentPreview
      .preview(attachment, () => this.knowledgeBaseService.downloadAttachment(attachment, this.article!.id))
      .subscribe({
        error: () => {
          this.errorMessage = 'Não foi possível pré-visualizar o anexo.';
        },
      });
  }

  downloadAttachment(attachment: KnowledgeAttachment): void {
    if (!this.fileAccess.canViewFile(attachment)) {
      this.errorMessage = 'Não tem permissão para visualizar ficheiros de áudio.';
      return;
    }

    if (!this.article?.id) {
      return;
    }

    this.knowledgeBaseService.downloadAttachment(attachment, this.article.id).subscribe({
      next: (blob) => {
        const url = window.URL.createObjectURL(blob);

        const link = document.createElement('a');
        link.href = url;
        link.download = attachment.originalName || attachment.fileName;

        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);

        window.URL.revokeObjectURL(url);
      },
      error: () => {
        this.errorMessage = 'Não foi possível descarregar o anexo.';
      },
    });
  }

  onDragOver(event: DragEvent): void {
    if (!this.ensureCanManageKnowledgeBase()) {
      return;
    }

    if (!this.isEditing) {
      return;
    }

    event.preventDefault();
    this.isDraggingFiles = true;
  }

  onDragLeave(event: DragEvent): void {
    if (!this.ensureCanManageKnowledgeBase()) {
      return;
    }

    if (!this.isEditing) {
      return;
    }

    event.preventDefault();
    this.isDraggingFiles = false;
  }

  onDropFiles(event: DragEvent): void {
    if (!this.ensureCanManageKnowledgeBase()) {
      return;
    }

    if (!this.isEditing) {
      return;
    }

    event.preventDefault();
    this.isDraggingFiles = false;

    const files = Array.from(event.dataTransfer?.files || []);

    if (!files.length) {
      return;
    }

    this.addAllowedFiles(files);
  }

  onFileInputChange(event: Event): void {
    if (!this.isEditing) {
      return;
    }

    const input = event.target as HTMLInputElement;
    const files = Array.from(input.files || []);

    if (!files.length) {
      return;
    }

    this.addAllowedFiles(files);

    input.value = '';
  }

  private addAllowedFiles(files: File[]): void {
    const { allowedFiles, rejectedAudioFiles } = this.fileAccess.filterUploadFiles(files);

    if (rejectedAudioFiles.length) {
      this.errorMessage =
        'Ficheiros de áudio só podem ser carregados por utilizadores Super Admin ou DU.';
    }

    if (!allowedFiles.length) {
      return;
    }

    const existingKeys = new Set(
      this.selectedFiles.map((file) => `${file.name}:${file.size}:${file.lastModified}`),
    );

    this.selectedFiles = [
      ...this.selectedFiles,
      ...allowedFiles.filter(
        (file) => !existingKeys.has(`${file.name}:${file.size}:${file.lastModified}`),
      ),
    ];
  }

  removeSelectedFile(index: number): void {
    this.selectedFiles = this.selectedFiles.filter((_, i) => i !== index);
  }

  uploadSelectedAttachments(): void {
    if (!this.ensureCanManageKnowledgeBase()) {
      return;
    }

    if (!this.article?.id || !this.selectedFiles.length || !this.isEditing) {
      return;
    }

    this.isUploadingAttachments = true;
    this.errorMessage = '';

    this.knowledgeBaseService
      .uploadArticleAttachments(this.article.id, this.selectedFiles)
      .subscribe({
        next: (updatedArticle) => {
          this.article = updatedArticle;
          this.articleName = updatedArticle.name;

          this.editableArticle = {
            name: updatedArticle.name,
            supplier: updatedArticle.supplier,
            status: updatedArticle.status,
            message: updatedArticle.message,
          };

          this.selectedFiles = [];
          this.isDraggingFiles = false;
          this.isEditing = false;
        },
        error: () => {
          this.errorMessage = 'Não foi possível carregar os anexos.';
        },
        complete: () => {
          this.isUploadingAttachments = false;
        },
      });
  }

  private hasArticleChanges(): boolean {
    if (!this.article) {
      return false;
    }

    return (
      this.editableArticle.name.trim() !== this.article.name ||
      this.editableArticle.supplier.trim() !== this.article.supplier ||
      this.editableArticle.status !== this.article.status ||
      this.editableArticle.message.trim() !== this.article.message
    );
  }

  getStatusLabel(status: string): string {
    const labels: Record<string, string> = {
      campaign_active: 'Campanha ativa',
      campaign_inactive: 'Campanha inativa',
      draft: 'Rascunho',
      archived: 'Arquivado',
    };

    return labels[status] || status;
  }

  formatDate(date: string): string {
    return new Intl.DateTimeFormat('pt-PT', {
      day: '2-digit',
      month: 'long',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(date));
  }

  getAttachmentUrl(path: string): string {
    return `${this.apiUrl}${path}`;
  }

  formatFileSize(bytes: number): string {
    if (bytes < 1024) {
      return `${bytes} B`;
    }

    if (bytes < 1024 * 1024) {
      return `${(bytes / 1024).toFixed(1)} KB`;
    }

    return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  }
}
