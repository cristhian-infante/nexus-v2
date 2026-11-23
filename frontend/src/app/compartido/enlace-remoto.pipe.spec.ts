import { TestBed } from '@angular/core/testing';
import { DomSanitizer } from '@angular/platform-browser';
import { describe, expect, it } from 'vitest';
import { EnlaceRemotoPipe } from './enlace-remoto.pipe';

/** El texto del enlace que el pipe marcó como seguro */
function enlace(herramienta: string, codigo: string): string | null {
  const pipe = TestBed.runInInjectionContext(() => new EnlaceRemotoPipe());
  const seguro = pipe.transform(herramienta, codigo);
  return seguro === null ? null : TestBed.inject(DomSanitizer).sanitize(4, seguro);
}

describe('EnlaceRemotoPipe', () => {
  it('abre AnyDesk y RustDesk con el ID, con la clave o el nombre y sin espacios', () => {
    expect(enlace('AnyDesk', '159 753 25')).toBe('anydesk:15975325');
    expect(enlace('Anydesk', '15975325')).toBe('anydesk:15975325');
    expect(enlace('RustDesk', '1 234 567 890')).toBe('rustdesk://1234567890');
  });

  it('no arma enlace para un programa sin enlace ni para un código con otros caracteres', () => {
    expect(enlace('Chrome', '123')).toBeNull();
    expect(enlace('AnyDesk', '')).toBeNull();
    expect(enlace('AnyDesk', '123?x=javascript:alert(1)')).toBeNull();
  });
});
