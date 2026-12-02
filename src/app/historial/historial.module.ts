import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';

import { IonicModule } from '@ionic/angular';

import { HistorialPageRoutingModule } from './historial-routing.module';

import { HistorialPage } from './historial.page';

import { ParticipationListFiltersModule } from '../shared/participation-list-filters/participation-list-filters.module';
import { AppSheetHeaderComponent } from '../shared/app-sheet-header/app-sheet-header.component';

@NgModule({
  imports: [
    CommonModule,
    FormsModule,
    IonicModule,
    HistorialPageRoutingModule,
    ParticipationListFiltersModule,
    AppSheetHeaderComponent,
  ],
  declarations: [HistorialPage]
})
export class HistorialPageModule {}
