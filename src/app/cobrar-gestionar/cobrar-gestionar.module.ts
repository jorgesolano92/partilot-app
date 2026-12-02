import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';

import { IonicModule } from '@ionic/angular';

import { CobrarGestionarPageRoutingModule } from './cobrar-gestionar-routing.module';

import { CobrarGestionarPage } from './cobrar-gestionar.page';
import { AppSheetHeaderComponent } from '../shared/app-sheet-header/app-sheet-header.component';

@NgModule({
  imports: [
    CommonModule,
    FormsModule,
    IonicModule,
    CobrarGestionarPageRoutingModule,
    AppSheetHeaderComponent
  ],
  declarations: [CobrarGestionarPage]
})
export class CobrarGestionarPageModule {}
