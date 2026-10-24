import { Component, inject } from '@angular/core';
import { ActivatedRoute } from '@angular/router';

/** Pantalla de un módulo que todavía no se migra desde v1. */
@Component({
  selector: 'nx-en-construccion',
  template: `
    <h1 class="text-2xl font-bold tracking-tight">{{ titulo }}</h1>
    <p class="mt-2 text-muted-foreground">Este módulo todavía se está migrando desde Nexus v1.</p>
  `,
})
export class EnConstruccion {
  protected readonly titulo: string = inject(ActivatedRoute).snapshot.data['titulo'];
}
