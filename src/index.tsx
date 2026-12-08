import { createRoot, type Root } from 'react-dom/client';
import { Provider, Theme } from '@navikt/ds-react';
// @ts-expect-error Vite resolves ?inline CSS imports to strings; ds-css exposes only an ambient type.
import akselBaseline from '@navikt/ds-css/dist/global/baseline.css?inline';
// @ts-expect-error Vite resolves ?inline CSS imports to strings; ds-css exposes only an ambient type.
import akselReset from '@navikt/ds-css/dist/global/reset.css?inline';
// @ts-expect-error Vite resolves ?inline CSS imports to strings; ds-css exposes only an ambient type.
import akselTokens from '@navikt/ds-css/dist/global/tokens.css?inline';
// @ts-expect-error Vite resolves ?inline CSS imports to strings; ds-css exposes only an ambient type.
import akselComponents from '@navikt/ds-css/dist/components.css?inline';
import customStyles from './styles.css?inline';
import App from './Skjema.js';
import type { Innsending, SesjonIntern, Suksesshandling } from './types.js';

const customElementStyles = [akselReset, akselTokens, akselBaseline, akselComponents, customStyles].join('\n');

export class MidlertidigTilgangSkjema extends HTMLElement {
  private _open = false;
  private _brukerId = '';
  private _onSubmit?: Innsending;
  private _suksesshandling?: Suksesshandling;
  private sessionSequence = 0;
  private activeSession: SesjonIntern | null = null;
  private reactRoot: Root | null = null;
  private mountPoint: HTMLDivElement | null = null;
  private portalRoot: HTMLDivElement | null = null;
  private styleSheet: CSSStyleSheet | null = null;

  get open(): boolean {
    return this._open;
  }

  set open(value: boolean) {
    const nextOpen = value === true;
    if (nextOpen === this._open) {
      return;
    }

    if (nextOpen) {
      this._open = true;
      if (this.isConnected) {
        this.startSession(this.deepActiveElement());
      }
    } else {
      this._open = false;
      this.invalidateSession(true);
      if (this.isConnected) {
        this.dispatchEvent(new CustomEvent('enkelttilgang-lukket'));
      }
    }
    this.render();
  }

  get brukerId(): string {
    return this._brukerId;
  }

  set brukerId(value: string) {
    const nextUserId = typeof value === 'string' ? value : '';
    if (nextUserId === this._brukerId) {
      return;
    }

    const opener = this.activeSession?.opener ?? null;
    this._brukerId = nextUserId;
    if (this._open && this.isConnected) {
      this.invalidateSession(false);
      this.startSession(opener);
    }
    this.render();
  }

  get onSubmit(): Innsending | undefined {
    return this._onSubmit;
  }

  set onSubmit(value: Innsending | undefined) {
    this._onSubmit = typeof value === 'function' ? value : undefined;
    this.render();
  }

  get suksesshandling(): Suksesshandling | undefined {
    return this._suksesshandling;
  }

  set suksesshandling(value: Suksesshandling | undefined) {
    if (
      value !== undefined &&
      (typeof value !== 'object' ||
        value === null ||
        typeof value.tekst !== 'string' ||
        !value.tekst.trim() ||
        typeof value.onClick !== 'function')
    ) {
      throw new TypeError('Suksesshandlingen må ha en knappetekst og en onClick-funksjon.');
    }
    this._suksesshandling = value;
    this.render();
  }

  connectedCallback(): void {
    this.setupShadowDom();
    if (this._open && !this.activeSession) {
      this.startSession(this.deepActiveElement());
    }
    this.render();
  }

  disconnectedCallback(): void {
    this._open = false;
    this._brukerId = '';
    this.invalidateSession(false);
    this.reactRoot?.unmount();
    this.reactRoot = null;
    this.mountPoint = null;
    this.portalRoot = null;
    this.shadowRoot?.replaceChildren();
  }

  private setupShadowDom(): void {
    const shadow = this.shadowRoot ?? this.attachShadow({ mode: 'open' });
    if (this.styleSheet === null) {
      this.styleSheet = new CSSStyleSheet();
      this.styleSheet.replaceSync(customElementStyles);
      shadow.adoptedStyleSheets = [...shadow.adoptedStyleSheets, this.styleSheet];
    }
    if (this.mountPoint) {
      return;
    }

    this.mountPoint = document.createElement('div');
    this.mountPoint.className = 'react-root';
    this.portalRoot = document.createElement('div');
    this.portalRoot.className = 'light dialog-portal';
    shadow.append(this.mountPoint, this.portalRoot);
    this.reactRoot = createRoot(this.mountPoint);
  }

  private startSession(opener: HTMLElement | null): void {
    this.activeSession = {
      id: ++this.sessionSequence,
      controller: new AbortController(),
      requestControllers: new Set(),
      opener,
      returnFocusAllowed: true,
      creationEventSent: false,
    };
  }

  private invalidateSession(returnFocusAllowed: boolean): void {
    const session = this.activeSession;
    this.activeSession = null;
    if (!session) {
      return;
    }

    session.returnFocusAllowed = returnFocusAllowed;
    session.controller.abort();
    session.requestControllers.forEach((controller) => controller.abort());
    session.requestControllers.clear();
  }

  private deepActiveElement(): HTMLElement | null {
    if (typeof document === 'undefined') {
      return null;
    }

    let activeElement: Element | null = document.activeElement;
    while (activeElement?.shadowRoot?.activeElement) {
      activeElement = activeElement.shadowRoot.activeElement;
    }
    return activeElement instanceof HTMLElement ? activeElement : null;
  }

  private render(): void {
    if (!this.reactRoot || !this.portalRoot) {
      return;
    }

    const session = this.activeSession;
    this.reactRoot.render(
      <Provider rootElement={this.portalRoot}>
        <Theme theme="light" hasBackground={false}>
          <App
            open={this._open}
            brukerId={this._brukerId}
            onSubmit={this._onSubmit}
            successActionText={this._suksesshandling?.tekst}
            session={session}
            onClose={() => {
              this.open = false;
            }}
            isSessionActive={(currentSession, requestController) =>
              this.isSessionActive(currentSession, requestController)
            }
            registerRequest={(currentSession, requestController) =>
              this.registerRequest(currentSession, requestController)
            }
            unregisterRequest={(currentSession, requestController) =>
              this.unregisterRequest(currentSession, requestController)
            }
            notifyCreated={(currentSession) => this.notifyCreated(currentSession)}
            onSuccessAction={(currentSession) => this.activateSuccessAction(currentSession)}
          />
        </Theme>
      </Provider>,
    );
  }

  private isSessionActive(session: SesjonIntern, requestController?: AbortController): boolean {
    return (
      this.isConnected &&
      this._open &&
      this.activeSession === session &&
      !session.controller.signal.aborted &&
      (!requestController || !requestController.signal.aborted)
    );
  }

  private registerRequest(session: SesjonIntern, requestController: AbortController): boolean {
    if (!this.isSessionActive(session)) {
      return false;
    }
    session.requestControllers.add(requestController);
    return true;
  }

  private unregisterRequest(session: SesjonIntern, requestController: AbortController): void {
    session.requestControllers.delete(requestController);
  }

  private notifyCreated(session: SesjonIntern): void {
    if (!this.isSessionActive(session) || session.creationEventSent) {
      return;
    }
    session.creationEventSent = true;
    this.dispatchEvent(new CustomEvent('enkelttilgang-opprettet'));
  }

  private activateSuccessAction(session: SesjonIntern): void {
    if (!this.isSessionActive(session) || !session.creationEventSent) {
      return;
    }
    const handling = this._suksesshandling;
    if (!handling) {
      return;
    }
    const onClick = handling.onClick;
    this.open = false;
    onClick();
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'midlertidig-tilgang-skjema': MidlertidigTilgangSkjema;
  }
}

export function registerMidlertidigTilgangSkjema(): void {
  if (typeof customElements !== 'undefined' && !customElements.get('midlertidig-tilgang-skjema')) {
    customElements.define('midlertidig-tilgang-skjema', MidlertidigTilgangSkjema);
  }
}

registerMidlertidigTilgangSkjema();

export type { Innsending, Innsendingsforesporsel, Innsendingsresultat, Suksesshandling, Varighet } from './types.js';
