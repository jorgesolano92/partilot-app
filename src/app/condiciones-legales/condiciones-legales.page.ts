import { Component, OnInit } from '@angular/core';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { NavController } from '@ionic/angular';
import { AuthService } from '../core/services/auth.service';
import { AppWarmupService } from '../core/services/app-warmup.service';
import { LegalDocumentMeta } from '../core/services/legal.service';

const LOCAL_LEGAL_DOCS: LegalDocumentMeta[] = [
  {
    key: 'terminos',
    slug: 'terminos-y-condiciones',
    title: 'Términos y condiciones',
    version: null,
    hash: null,
    url: 'assets/legal/terminos-y-condiciones.html',
  },
  {
    key: 'privacidad',
    slug: 'politica-de-privacidad',
    title: 'Política de privacidad',
    version: null,
    hash: null,
    url: 'assets/legal/politica-de-privacidad.html',
  },
  {
    key: 'aviso',
    slug: 'aviso-legal',
    title: 'Aviso legal',
    version: null,
    hash: null,
    url: 'assets/legal/aviso-legal.html',
  },
];

@Component({
  selector: 'app-condiciones-legales',
  templateUrl: './condiciones-legales.page.html',
  styleUrls: ['./condiciones-legales.page.scss'],
  standalone: false,
})
export class CondicionesLegalesPage implements OnInit {
  documents: LegalDocumentMeta[] = LOCAL_LEGAL_DOCS;
  selectedSlug = 'terminos-y-condiciones';
  safeUrl: SafeResourceUrl | null = null;
  safeHtml: string | null = null;
  loading = false;
  error = '';

  constructor(
    private sanitizer: DomSanitizer,
    private navCtrl: NavController,
    private appWarmupService: AppWarmupService,
    public authService: AuthService
  ) {}

  goBack() {
    this.navCtrl.back();
  }

  ngOnInit() {
    this.selectDocument(this.selectedSlug);
  }

  selectDocument(slug: string) {
    this.selectedSlug = slug;
    this.error = '';

    const cachedHtml = this.appWarmupService.getLegalHtml(slug);
    if (cachedHtml) {
      this.safeHtml = cachedHtml;
      this.safeUrl = null;
      this.loading = false;
      return;
    }

    const doc = this.documents.find((item) => item.slug === slug);
    if (!doc?.url) {
      this.error = 'Documento no disponible.';
      this.safeUrl = null;
      this.safeHtml = null;
      this.loading = false;
      return;
    }

    this.safeHtml = null;
    this.safeUrl = this.sanitizer.bypassSecurityTrustResourceUrl(doc.url);
    this.loading = false;
  }
}
