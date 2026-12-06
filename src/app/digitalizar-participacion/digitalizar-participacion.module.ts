import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';

import { IonicModule } from '@ionic/angular';

import { DigitalizarParticipacionPageRoutingModule } from './digitalizar-participacion-routing.module';

import { DigitalizarParticipacionPage } from './digitalizar-participacion.page';
import { AppSheetHeaderComponent } from '../shared/app-sheet-header/app-sheet-header.component';

@NgModule({
  imports: [
    CommonModule,
    FormsModule,
    IonicModule,
    DigitalizarParticipacionPageRoutingModule,
    AppSheetHeaderComponent
  ],
  declarations: [DigitalizarParticipacionPage]
})
export class DigitalizarParticipacionPageModule {}
