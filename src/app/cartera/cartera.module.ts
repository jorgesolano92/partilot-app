import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';

import { IonicModule } from '@ionic/angular';

import { CarteraPageRoutingModule } from './cartera-routing.module';

import { CarteraPage } from './cartera.page';

import { ParticipationListFiltersModule } from '../shared/participation-list-filters/participation-list-filters.module';
import { AppSheetHeaderComponent } from '../shared/app-sheet-header/app-sheet-header.component';

@NgModule({
  imports: [
    CommonModule,
    FormsModule,
    IonicModule,
    CarteraPageRoutingModule,
    ParticipationListFiltersModule,
    AppSheetHeaderComponent,
  ],
  declarations: [CarteraPage]
})
export class CarteraPageModule {}
