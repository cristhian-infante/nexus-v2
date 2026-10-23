import { Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { HlmToaster } from '@spartan-ng/helm/sonner';
import { Confirmacion } from './compartido/confirmacion';
import { aplicarApariencia } from './nucleo/apariencia';

@Component({
  imports: [RouterOutlet, HlmToaster, Confirmacion],
  selector: 'app-root',
  template: '<router-outlet /><hlm-toaster richColors position="top-right" /><nx-confirmacion />',
})
export class App {
  constructor() {
    aplicarApariencia();
  }
}
