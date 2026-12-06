import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { IonicModule } from '@ionic/angular';
import { RouterModule, Routes } from '@angular/router';
import { BiometricSetupPage } from './biometric-setup.page';

const routes: Routes = [
  {
    path: '',
    component: BiometricSetupPage,
  },
];

@NgModule({
  imports: [CommonModule, IonicModule, RouterModule.forChild(routes)],
  declarations: [BiometricSetupPage],
})
export class BiometricSetupPageModule {}
