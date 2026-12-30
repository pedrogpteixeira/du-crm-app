import { LoadingSkeleton } from '../../../shared/components/loading-skeleton/loading-skeleton';
import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  inject,
} from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { catchError, finalize, map, of, switchMap } from 'rxjs';

import {
  CurrentKnowledgeFolder,
  KnowledgeArticle,
  KnowledgeBaseService,
  KnowledgeFolder as KnowledgeFolderModel,
} from '../../../core/services/knowledge-base';


import { Auth } from '../../../core/services/auth';
import { FileDropzone } from '../../../shared/components/file-dropzone/file-dropzone';

@Component({
  selector: 'app-knowledge-folder',
  imports: [
    LoadingSkeleton,
    CommonModule,
    RouterLink,
    FormsModule,
    FileDropzone,
  ],
  templateUrl: './knowledge-folder.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './knowledge-folder.scss',
})
export class KnowledgeFolder implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  private readonly knowledgeBaseService =
    inject(KnowledgeBaseService);


  private readonly auth = inject(Auth);

  folderId: string | null = null;

  subfolders: KnowledgeFolderModel[] = [];
  articles: KnowledgeArticle[] = [];

  currentFolder: CurrentKnowledgeFolder | null = null;

  folderName = 'Pasta';

  selectedSupplier = '';
  selectedCompanyId = '';


  isLoading = false;
  isDeleting = false;
  isCreatingArticle = false;
  isUploadingArticleAttachments = false;

  selectedArticleFiles: File[] = [];
  createdArticleForAttachmentRetry: KnowledgeArticle | null = null;
  articleAttachmentUploadFailed = false;

  canManageKnowledgeBase = false;
  canDeleteKnowledgeBase = false;

  errorMessage = '';

  showCreateFolderModal = false;
  showCreateArticleModal = false;

  newFolder = {
    name: '',
    description: '',
  };

  newArticle = {
    name: '',
    supplier: '',
    status: 'campaign_active',
    message: '',
  };

  ngOnInit(): void {
    this.initializePermissions();
    
    this.route.paramMap.subscribe((params) => {
      this.folderId = params.get('id');

      if (this.folderId) {
        this.loadFolderContents(this.folderId);
      }
    });

    this.route.queryParamMap.subscribe((params) => {
      this.folderName =
        params.get('name') || 'Pasta';

      this.selectedSupplier =
        params.get('supplier') || '';

      this.selectedCompanyId =
        params.get('companyId') || '';

      this.newArticle.supplier =
        this.selectedSupplier;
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

    this.errorMessage =
      'Não tens permissão para realizar esta operação.';

    return false;
  }

  loadFolderContents(folderId: string): void {
    this.isLoading = true;
    this.errorMessage = '';

    this.knowledgeBaseService
      .getFolderContents(folderId)
      .subscribe({
        next: (contents) => {
          this.currentFolder =
            contents.currentFolder ?? null;

          this.folderName =
            contents.currentFolder?.name ||
            this.route.snapshot.queryParamMap.get(
              'name',
            ) ||
            'Pasta';

          this.subfolders = contents.folders;
          this.articles = contents.articles;
        },
        error: () => {
          this.errorMessage =
            'Não foi possível carregar o conteúdo da pasta.';

          this.isLoading = false;
        },
        complete: () => {
          this.isLoading = false;
        },
      });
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

  openCreateFolderModal(): void {
    if (!this.ensureCanManageKnowledgeBase()) {
      return;
    }

    this.errorMessage = '';
    this.showCreateFolderModal = true;
  }

  closeCreateFolderModal(): void {
    this.showCreateFolderModal = false;

    this.newFolder = {
      name: '',
      description: '',
    };
  }

  createFolder(): void {
    if (!this.ensureCanManageKnowledgeBase()) {
      return;
    }
    
    const folderName =
      this.newFolder.name.trim();

    if (!folderName) {
      this.errorMessage =
        'O nome da pasta é obrigatório.';

      return;
    }

    if (!this.folderId) {
      this.errorMessage =
        'Não foi possível identificar a pasta atual.';

      return;
    }

    const duplicate = this.subfolders.some(
      (folder) =>
        folder.name.trim().toLowerCase() ===
        folderName.toLowerCase(),
    );

    if (duplicate) {
      this.errorMessage =
        'Já existe uma pasta com esse nome.';

      return;
    }

    this.errorMessage = '';

    this.knowledgeBaseService
      .createFolder({
        name: folderName,
        description:
          this.newFolder.description.trim(),
        parentFolder: this.folderId,
      })
      .subscribe({
        next: () => {
          this.closeCreateFolderModal();
          this.loadFolderContents(this.folderId!);
        },
        error: () => {
          this.errorMessage =
            'Não foi possível criar a pasta.';
        },
      });
  }

  deleteFolder(): void {
    if (!this.canDeleteKnowledgeBase) {
      return;
    }

    if (!this.folderId) {
      return;
    }

    const hasContents =
      this.subfolders.length > 0 ||
      this.articles.length > 0;

    if (hasContents) {
      const confirmed = confirm(
        'Esta pasta contém subpastas ou artigos. Tens a certeza que queres eliminá-la? Esta ação não pode ser revertida.',
      );

      if (!confirmed) {
        return;
      }
    }

    this.isDeleting = true;
    this.errorMessage = '';

    this.knowledgeBaseService
      .deleteFolder(
        this.folderId,
        hasContents,
      )
      .subscribe({
        next: () => {
          this.router.navigate([
            '/home/knowledge-base',
          ]);
        },
        error: () => {
          this.errorMessage =
            'Não foi possível eliminar a pasta.';

          this.isDeleting = false;
        },
        complete: () => {
          this.isDeleting = false;
        },
      });
  }

  openCreateArticleModal(): void {
    if (!this.ensureCanManageKnowledgeBase()) {
      return;
    }

    this.errorMessage = '';

    this.newArticle.supplier =
      this.selectedSupplier;

    this.showCreateArticleModal = true;
  }

  closeCreateArticleModal(): void {
    if (this.isCreatingArticle || this.isUploadingArticleAttachments) {
      return;
    }

    const shouldRefresh = !!this.createdArticleForAttachmentRetry;

    this.showCreateArticleModal = false;

    this.newArticle = {
      name: '',
      supplier: this.selectedSupplier,
      status: 'campaign_active',
      message: '',
    };

    this.selectedArticleFiles = [];
    this.createdArticleForAttachmentRetry = null;
    this.articleAttachmentUploadFailed = false;
    this.errorMessage = '';

    if (shouldRefresh && this.folderId) {
      this.loadFolderContents(this.folderId);
    }
  }

  onArticleFilesChange(files: File[]): void {
    if (this.isCreatingArticle || this.isUploadingArticleAttachments) {
      return;
    }

    this.selectedArticleFiles = files;
  }

  get isArticleCreationBusy(): boolean {
    return this.isCreatingArticle || this.isUploadingArticleAttachments;
  }

  createArticle(): void {
    if (!this.ensureCanManageKnowledgeBase()) {
      return;
    }
    
    const currentUser =
      this.auth.getCurrentUser();

    const articleName =
      this.newArticle.name.trim();

    const supplier =
      this.newArticle.supplier.trim() ||
      this.selectedSupplier.trim();

    if (!articleName) {
      this.errorMessage =
        'O nome do artigo é obrigatório.';

      return;
    }

    if (!this.folderId) {
      this.errorMessage =
        'Não foi possível identificar a pasta atual.';

      return;
    }

    if (!currentUser?.id) {
      this.errorMessage =
        'Não foi possível identificar o utilizador autenticado.';

      return;
    }

    if (!supplier) {
      this.errorMessage =
        'O fornecedor é obrigatório.';

      return;
    }

    const filesToUpload = [...this.selectedArticleFiles];

    this.isCreatingArticle = true;
    this.articleAttachmentUploadFailed = false;
    this.errorMessage = '';

    this.knowledgeBaseService
      .createArticle({
        folderId: this.folderId,
        name: articleName,
        supplier,
        status: this.newArticle.status,
        message:
          this.newArticle.message.trim(),
        createdBy: currentUser.id,
      })
      .pipe(
        switchMap((article) => {
          this.isCreatingArticle = false;

          if (!filesToUpload.length) {
            return of({
              article,
              uploadFailed: false,
            });
          }

          this.isUploadingArticleAttachments = true;

          return this.knowledgeBaseService
            .uploadArticleAttachments(article.id, filesToUpload)
            .pipe(
              map((updatedArticle) => ({
                article: updatedArticle,
                uploadFailed: false,
              })),
              catchError(() =>
                of({
                  article,
                  uploadFailed: true,
                }),
              ),
              finalize(() => {
                this.isUploadingArticleAttachments = false;
              }),
            );
        }),
        finalize(() => {
          this.isCreatingArticle = false;
        }),
      )
      .subscribe({
        next: ({ article, uploadFailed }) => {
          if (uploadFailed) {
            this.createdArticleForAttachmentRetry = article;
            this.articleAttachmentUploadFailed = true;
            this.errorMessage =
              'O artigo foi criado, mas não foi possível enviar os anexos. Podes tentar novamente sem criar outro artigo.';
            return;
          }

          this.isCreatingArticle = false;
          this.isUploadingArticleAttachments = false;
          this.closeCreateArticleModal();
          this.loadFolderContents(this.folderId!);
        },
        error: () => {
          this.errorMessage =
            'Não foi possível criar o artigo.';
        },
      });
  }

  retryArticleAttachments(): void {
    if (
      !this.createdArticleForAttachmentRetry?.id ||
      !this.selectedArticleFiles.length ||
      this.isArticleCreationBusy
    ) {
      return;
    }

    this.isUploadingArticleAttachments = true;
    this.articleAttachmentUploadFailed = false;
    this.errorMessage = '';

    this.knowledgeBaseService
      .uploadArticleAttachments(
        this.createdArticleForAttachmentRetry.id,
        this.selectedArticleFiles,
      )
      .pipe(
        finalize(() => {
          this.isUploadingArticleAttachments = false;
        }),
      )
      .subscribe({
        next: () => {
          this.isUploadingArticleAttachments = false;
          this.closeCreateArticleModal();
        },
        error: () => {
          this.articleAttachmentUploadFailed = true;
          this.errorMessage =
            'Não foi possível enviar os anexos. O artigo já está criado e podes tentar novamente.';
        },
      });
  }

  formatDate(date: string): string {
    return new Intl.DateTimeFormat(
      'pt-PT',
      {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      },
    ).format(new Date(date));
  }


  getSubfolderQueryParams(
    subfolder: KnowledgeFolderModel,
  ): Record<string, string> {
    return {
      name: subfolder.name,
      supplier: this.selectedSupplier,
      companyId: this.selectedCompanyId,
    };
  }

  getArticleQueryParams(
    article: KnowledgeArticle,
  ): Record<string, string> {
    return {
      name: article.name,
      supplier:
        article.supplier ||
        this.selectedSupplier,
      companyId: this.selectedCompanyId,
    };
  }

}
