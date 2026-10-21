import { Component, OnInit, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { MsalService } from '@azure/msal-angular';

@Component({
  imports: [RouterOutlet],
  selector: 'app-root',
  template: '<router-outlet />',
})
export class App implements OnInit {
  private readonly msal = inject(MsalService);

  /** Al volver del login de Microsoft, MSAL procesa la respuesta y deja la cuenta activa. */
  ngOnInit(): void {
    this.msal.handleRedirectObservable().subscribe((resultado) => {
      const cuenta = resultado?.account ?? this.msal.instance.getAllAccounts()[0];

      if (cuenta) {
        this.msal.instance.setActiveAccount(cuenta);
      }
    });
  }
}
