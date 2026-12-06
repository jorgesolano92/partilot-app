import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';

import { IonicModule } from '@ionic/angular';

import { PerfilPageRoutingModule } from './perfil-routing.module';

import { PerfilPage } from './perfil.page';
import { AppSheetHeaderComponent } from '../shared/app-sheet-header/app-sheet-header.component';

@NgModule({
  imports: [
    CommonModule,
    FormsModule,
    IonicModule,
    PerfilPageRoutingModule,
    AppSheetHeaderComponent
  ],
  declarations: [PerfilPage]
})
export class PerfilPageModule {}
