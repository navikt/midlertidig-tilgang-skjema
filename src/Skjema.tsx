import {
  Button,
  DatePicker,
  InlineMessage,
  Modal,
  Popover,
  Radio,
  RadioGroup,
  Textarea,
  TextField,
  useDatepicker,
} from '@navikt/ds-react';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { erInnenforDatoGrenser, formaterLokalDatoYYYYMMDD, hentDatoGrenser } from './dates.js';
import type { Innsending, Innsendingsresultat, SesjonIntern, Varighet } from './types.js';

type Feiltype = 'begrunnelse' | 'varighet' | 'dato';
type Status = 'idle' | 'submitting' | 'technical' | 'unknown' | 'success';
type Varighetstype = Varighet['type'];

interface SkjemaProps {
  open: boolean;
  brukerId: string;
  onSubmit?: Innsending;
  session: SesjonIntern | null;
  onClose: () => void;
  isSessionActive: (session: SesjonIntern, requestController?: AbortController) => boolean;
  registerRequest: (session: SesjonIntern, requestController: AbortController) => boolean;
  unregisterRequest: (session: SesjonIntern, requestController: AbortController) => void;
  notifyCreated: (session: SesjonIntern) => void;
}

const FELTTEKST: Record<Feiltype, string> = {
  begrunnelse: 'Skriv en begrunnelse på mellom 10 og 255 tegn.',
  varighet: 'Velg hvor lenge du trenger tilgang.',
  dato: 'Velg en dato fra i morgen og opptil tre måneder frem.',
};

function erInnsendingsresultat(value: unknown): value is Innsendingsresultat {
  if (typeof value !== 'object' || value === null || !('status' in value)) {
    return false;
  }

  const status = (value as { status?: unknown }).status;
  if (status === 'opprettet' || status === 'teknisk-feil' || status === 'ukjent') {
    return true;
  }

  if (status !== 'valideringsfeil') {
    return false;
  }

  const felter = (value as { felter?: unknown }).felter;
  return (
    Array.isArray(felter) &&
    felter.length > 0 &&
    felter.every((felt): felt is Feiltype => felt === 'begrunnelse' || felt === 'varighet' || felt === 'dato')
  );
}

function App(props: SkjemaProps) {
  if (!props.open || !props.session) {
    return null;
  }

  return <EnkelttilgangDialog key={props.session.id} {...props} session={props.session} />;
}

function EnkelttilgangDialog({
  brukerId,
  onSubmit,
  session,
  onClose,
  isSessionActive,
  registerRequest,
  unregisterRequest,
  notifyCreated,
}: SkjemaProps & { session: SesjonIntern }) {
  const [begrunnelse, setBegrunnelse] = useState('');
  const [varighetstype, setVarighetstype] = useState<Varighetstype | null>(null);
  const [errors, setErrors] = useState<Set<Feiltype>>(() => new Set());
  const [status, setStatus] = useState<Status>('idle');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [dialogElement, setDialogElement] = useState<HTMLDialogElement | null>(null);
  const statusRef = useRef<HTMLDivElement>(null);
  const focusInvalidFieldRequested = useRef(false);
  const begrunnelseRef = useRef<HTMLTextAreaElement>(null);
  const varighetRef = useRef<HTMLInputElement>(null);
  const datoRef = useRef<HTMLInputElement>(null);
  const submittingRef = useRef(false);
  const [kalenderKnapp, setKalenderKnapp] = useState<HTMLButtonElement | null>(null);
  const kalenderRef = useRef<HTMLDivElement>(null);
  const kalenderId = useId();
  const [bounds, setBounds] = useState(hentDatoGrenser);

  // Let Aksel parse the input; validate the range separately against the current Oslo day.
  const { datepickerProps, inputProps, selectedDay } = useDatepicker({
    today: bounds.iDag,
    required: true,
    onDateChange: (date) => {
      const currentBounds = hentDatoGrenser();
      setBounds(currentBounds);
      if (erInnenforDatoGrenser(date, currentBounds)) {
        setErrors((previous) => {
          const next = new Set(previous);
          next.delete('dato');
          return next;
        });
      }
    },
  });

  useEffect(() => {
    if (!dialogElement) {
      return;
    }

    // Native dialogs can send Tab to browser chrome at the boundary instead of looping.
    const handleTab = (event: KeyboardEvent) => {
      if (event.key !== 'Tab' || event.altKey || event.ctrlKey || event.metaKey || event.defaultPrevented) {
        return;
      }

      const controls = Array.from(
        dialogElement.querySelectorAll<HTMLElement>('button, input, textarea, select, a[href], [tabindex]'),
      ).filter(
        (element) =>
          element.tabIndex >= 0 &&
          !element.matches(':disabled') &&
          !element.closest('[inert]') &&
          element.checkVisibility({ checkVisibilityCSS: true }),
      );
      const first = controls[0];
      const last = controls.at(-1);
      const root = dialogElement.getRootNode();
      const activeElement = root instanceof ShadowRoot ? root.activeElement : dialogElement.ownerDocument.activeElement;
      if (
        first &&
        last &&
        ((!event.shiftKey && activeElement === last) || (event.shiftKey && activeElement === first))
      ) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      }
    };

    dialogElement.addEventListener('keydown', handleTab);
    return () => dialogElement.removeEventListener('keydown', handleTab);
  }, [dialogElement]);

  useEffect(() => {
    if (datepickerProps.open) {
      kalenderRef.current?.focus();
    }
  }, [datepickerProps.open]);

  useEffect(
    () => () => {
      if (session.returnFocusAllowed && session.opener?.isConnected) {
        session.opener.focus();
      }
    },
    [session],
  );

  useEffect(() => {
    if (!focusInvalidFieldRequested.current) {
      return;
    }
    focusInvalidFieldRequested.current = false;

    if (errors.has('varighet') || (errors.has('dato') && varighetstype !== 'egendefinert')) {
      varighetRef.current?.focus();
    } else if (varighetstype === 'egendefinert' && errors.has('dato')) {
      datoRef.current?.focus();
    } else if (errors.has('begrunnelse')) {
      begrunnelseRef.current?.focus();
    }
  }, [errors, varighetstype]);

  useEffect(() => {
    if ((status === 'technical' || status === 'unknown' || status === 'success') && statusRef.current) {
      statusRef.current.focus();
    }
  }, [status]);

  const handleDurationChange = (value: string) => {
    if (value === 'ut-dagen' || value === 'tre-dager' || value === 'egendefinert') {
      setVarighetstype(value);
      setErrors((previous) => {
        const next = new Set(previous);
        next.delete('varighet');
        next.delete('dato');
        return next;
      });
    }
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submittingRef.current || status === 'unknown' || status === 'success' || !isSessionActive(session)) {
      return;
    }

    const currentBounds = hentDatoGrenser();
    setBounds(currentBounds);
    const trimmedReason = begrunnelse.trim();
    const nextErrors = new Set<Feiltype>();
    if (trimmedReason.length < 10 || trimmedReason.length > 255) {
      nextErrors.add('begrunnelse');
    }
    if (!varighetstype) {
      nextErrors.add('varighet');
    }

    let varighet: Varighet | undefined;
    if (varighetstype === 'ut-dagen') {
      varighet = { type: 'ut-dagen' };
    } else if (varighetstype === 'tre-dager') {
      varighet = { type: 'tre-dager' };
    } else if (varighetstype === 'egendefinert') {
      if (!erInnenforDatoGrenser(selectedDay, currentBounds)) {
        nextErrors.add('dato');
      } else {
        varighet = { type: 'egendefinert', tilDato: formaterLokalDatoYYYYMMDD(selectedDay) };
      }
    }

    if (nextErrors.size > 0) {
      focusInvalidFieldRequested.current = true;
    }
    setErrors(nextErrors);
    if (nextErrors.size > 0) {
      setStatus('idle');
      return;
    }
    if (!varighet || !onSubmit || !brukerId.trim()) {
      return;
    }

    submittingRef.current = true;
    setIsSubmitting(true);
    setStatus('submitting');
    const requestController = new AbortController();
    if (!registerRequest(session, requestController)) {
      submittingRef.current = false;
      setIsSubmitting(false);
      setStatus('idle');
      return;
    }

    try {
      const result = await onSubmit(
        {
          brukerId,
          begrunnelse: trimmedReason,
          varighet,
        },
        { signal: requestController.signal },
      );

      if (!isSessionActive(session, requestController)) {
        return;
      }
      if (!erInnsendingsresultat(result)) {
        setStatus('unknown');
        return;
      }

      switch (result.status) {
        case 'opprettet':
          setStatus('success');
          notifyCreated(session);
          break;
        case 'valideringsfeil':
          focusInvalidFieldRequested.current = true;
          setErrors(new Set(result.felter));
          setStatus('idle');
          break;
        case 'teknisk-feil':
          setStatus('technical');
          break;
        case 'ukjent':
          setStatus('unknown');
          break;
      }
    } catch {
      if (isSessionActive(session, requestController)) {
        setStatus('unknown');
      }
    } finally {
      unregisterRequest(session, requestController);
      if (isSessionActive(session)) {
        submittingRef.current = false;
        setIsSubmitting(false);
      }
    }
  };

  const hasIntegrationError = !onSubmit || !brukerId.trim();
  const reasonError = errors.has('begrunnelse') ? FELTTEKST.begrunnelse : undefined;
  const durationError =
    errors.has('dato') && varighetstype !== 'egendefinert'
      ? 'Varigheten ble ikke godkjent. Velg hvor lenge du trenger tilgang på nytt.'
      : errors.has('varighet')
        ? FELTTEKST.varighet
        : undefined;
  const invalidTypedDate =
    varighetstype === 'egendefinert' && inputProps.value !== '' && !erInnenforDatoGrenser(selectedDay, bounds);
  const dateError = errors.has('dato') || invalidTypedDate ? FELTTEKST.dato : undefined;

  let alert: {
    status: 'error' | 'warning';
    title: string;
    content: string;
  } | null = null;
  if (hasIntegrationError) {
    alert = {
      status: 'error',
      title: 'Du kan ikke be om tilgang akkurat nå',
      content: !onSubmit
        ? 'Lukk dette vinduet og prøv igjen senere.'
        : 'Vi mangler opplysninger om hvem du trenger tilgang til. Lukk dette vinduet og søk opp brukeren på nytt.',
    };
  } else if (status === 'technical') {
    alert = {
      status: 'error',
      title: 'Vi kunne ikke registrere forespørselen',
      content: 'Prøv igjen om litt.',
    };
  } else if (status === 'unknown') {
    alert = {
      status: 'warning',
      title: 'Vi vet ikke om du har fått tilgang',
      content: 'Lukk dette vinduet og prøv å åpne brukeren igjen før du ber om tilgang på nytt.',
    };
  }

  // Use native Modal until Aksel Dialog's focus boundary supports Shadow DOM.
  return (
    <Modal
      ref={setDialogElement}
      open
      portal
      onClose={onClose}
      className="tilgang-dialog"
      width="700px"
      header={{ heading: 'Enkelttilgang' }}
    >
      <Modal.Body>
        {status === 'success' ? (
          <InlineMessage ref={statusRef} status="success" role="status" tabIndex={-1}>
            Midlertidig tilgang er opprettet. Du kan nå prøve å åpne brukeren igjen.
          </InlineMessage>
        ) : (
          <div className="tilgang-dialog-body">
            {alert && (
              <InlineMessage
                ref={status === 'technical' || status === 'unknown' ? statusRef : undefined}
                tabIndex={status === 'technical' || status === 'unknown' ? -1 : undefined}
                status={alert.status}
                role="alert"
              >
                {alert.title}. {alert.content}
              </InlineMessage>
            )}
            <form className="tilgang-form" noValidate onSubmit={handleSubmit}>
              <TextField label="Bruker" value={brukerId} readOnly />
              <RadioGroup
                id="tilgang-varighet"
                legend="Varighet på tilgangen"
                name="tilgang-varighet"
                value={varighetstype ?? undefined}
                onChange={handleDurationChange}
                error={durationError}
                required
              >
                <Radio ref={varighetRef} id="tilgang-varighet-ut-dagen" value="ut-dagen">
                  Ut dagen
                </Radio>
                <Radio id="tilgang-varighet-tre-dager" value="tre-dager">
                  3 dager
                </Radio>
                <Radio id="tilgang-varighet-egendefinert" value="egendefinert">
                  Egendefinert
                </Radio>
              </RadioGroup>
              {varighetstype === 'egendefinert' && (
                <div id="tilgang-dato">
                  <div className="tilgang-datofelt">
                    <TextField
                      ref={datoRef}
                      label="Til og med"
                      autoComplete="off"
                      value={inputProps.value?.toString() ?? ''}
                      onChange={inputProps.onChange}
                      onFocus={inputProps.onFocus}
                      onBlur={inputProps.onBlur}
                      required
                      error={dateError}
                    />
                    <Button
                      ref={setKalenderKnapp}
                      type="button"
                      variant="secondary"
                      aria-expanded={datepickerProps.open ?? false}
                      aria-controls={datepickerProps.open ? kalenderId : undefined}
                      aria-haspopup="dialog"
                      onClick={() => {
                        setBounds(hentDatoGrenser());
                        datepickerProps.onOpenToggle?.();
                      }}
                    >
                      Åpne datovelger
                    </Button>
                  </div>
                  {datepickerProps.open && (
                    <Popover
                      ref={kalenderRef}
                      id={kalenderId}
                      role="dialog"
                      aria-label="Velg dato"
                      tabIndex={-1}
                      anchorEl={kalenderKnapp}
                      open
                      placement="bottom-start"
                      onClose={() => datepickerProps.onClose?.()}
                      onKeyDown={(event) => {
                        if (event.key === 'Escape') {
                          event.preventDefault();
                          event.stopPropagation();
                          datepickerProps.onClose?.();
                          kalenderKnapp?.focus();
                        }
                      }}
                    >
                      <DatePicker.Standalone
                        mode="single"
                        selected={selectedDay}
                        month={datepickerProps.month}
                        onMonthChange={datepickerProps.onMonthChange}
                        fromDate={bounds.fraDato}
                        toDate={bounds.tilDato}
                        today={bounds.iDag}
                        onDayClick={(day, modifiers, event) => {
                          datepickerProps.onDayClick?.(day, modifiers, event);
                          kalenderKnapp?.focus();
                        }}
                      />
                    </Popover>
                  )}
                </div>
              )}
              <Textarea
                id="tilgang-begrunnelse"
                ref={begrunnelseRef}
                label="Hvorfor trenger du tilgang til brukeren?"
                value={begrunnelse}
                autoComplete="off"
                onChange={(event) => {
                  setBegrunnelse(event.target.value);
                  setErrors((previous) => {
                    const next = new Set(previous);
                    next.delete('begrunnelse');
                    return next;
                  });
                }}
                maxLength={255}
                required
                error={reasonError}
              />
              <p className="tilgang-logginformasjon">
                Alle enkelttilganger og begrunnelser loggføres. Begrunnelsene blir sjekket for å avdekke bruk uten
                tjenstlig behov.
              </p>
              <div className="tilgang-footer">
                <Button type="button" variant="secondary" onClick={onClose}>
                  Avbryt
                </Button>
                <Button
                  type="submit"
                  loading={isSubmitting}
                  aria-label="Be om tilgang"
                  disabled={isSubmitting || status === 'unknown' || hasIntegrationError}
                >
                  Be om tilgang
                </Button>
              </div>
            </form>
          </div>
        )}
      </Modal.Body>
      {status === 'success' && (
        <Modal.Footer className="tilgang-footer">
          <Button type="button" onClick={onClose}>
            Lukk
          </Button>
        </Modal.Footer>
      )}
    </Modal>
  );
}

export default App;
