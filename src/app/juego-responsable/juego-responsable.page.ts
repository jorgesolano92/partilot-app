import { Component } from '@angular/core';
import { AuthService } from '../core/services/auth.service';
import { ExternalLinkService } from '../core/services/external-link.service';

@Component({
  selector: 'app-juego-responsable',
  templateUrl: './juego-responsable.page.html',
  styleUrls: ['./juego-responsable.page.scss'],
  standalone: false,
})
export class JuegoResponsablePage {
  /** Recursos oficiales de juego seguro: FEJAR y DGOJ. */
  readonly fejarPhone = '900 200 225';
  readonly fejarPhoneTel = '900200225';
  readonly fejarUrl = 'https://fejar.org/';
  readonly juegoSeguroUrl = 'https://www.ordenacionjuego.es/participantes-juego/juego-seguro';

  constructor(
    public authService: AuthService,
    private externalLinks: ExternalLinkService
  ) {}

  openJuegoSeguro(): void {
    void this.externalLinks.open(this.juegoSeguroUrl);
  }

  openFejar(): void {
    void this.externalLinks.open(this.fejarUrl);
  }
}
