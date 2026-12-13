import { Component, ElementRef, computed, effect, inject, signal, viewChild } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ContentService } from '../content/content.service';
import { RecaptchaService } from '../content/recaptcha.service';

type SendState = 'idle' | 'sending' | 'sent' | 'error';

interface ContactResponse {
  ok: boolean;
  error?: string;
}

const DEFAULT_ERROR = 'Your message could not be sent. Please try again later.';
const ERROR_MESSAGES: Record<string, string> = {
  captcha: 'We could not verify that you are human. Please refresh the page and try again.',
  rate_limited: 'A message was sent from this address a moment ago. Please wait a minute and try again.',
  invalid: 'One of the fields is not valid. Please check your details and try again.',
  bad_request: DEFAULT_ERROR,
  server_error: DEFAULT_ERROR,
};

/**
 * Posts messages to a Google Apps Script web app (CONTACT_FORM_ENDPOINT) that emails the recipients.
 * An invisible reCAPTCHA Enterprise token (action "contact") is sent along and verified there.
 * Endpoint and site key come from /config.json, so the form turns on without a rebuild.
 */
@Component({
  selector: 'app-contact-form',
  imports: [ReactiveFormsModule],
  templateUrl: './contact-form.html',
  styleUrl: './contact-form.scss',
})
export class ContactForm {
  private readonly config = toSignal(inject(ContentService).config$, { initialValue: null });
  private readonly recaptcha = inject(RecaptchaService);

  private readonly endpoint = computed(() => this.config()?.contactFormEndpoint ?? '');
  private readonly siteKey = computed(() => this.config()?.recaptchaSiteKey ?? '');
  protected readonly enabled = computed(() => !!this.endpoint() && !!this.siteKey());
  protected readonly state = signal<SendState>('idle');
  private readonly successNotice = viewChild<ElementRef<HTMLElement>>('successNotice');
  protected readonly errorMessage = signal(DEFAULT_ERROR);
  protected readonly submitted = signal(false);

  protected readonly form = inject(FormBuilder).nonNullable.group({
    name: ['', [Validators.required, Validators.maxLength(120)]],
    email: ['', [Validators.required, Validators.email, Validators.maxLength(200)]],
    phone: ['', [Validators.maxLength(40), Validators.pattern(/^[\d\s+()-]*$/)]],
    subject: ['', [Validators.required, Validators.maxLength(200)]],
    message: ['', [Validators.maxLength(5000)]],
    // Honeypot: hidden from people, filled in by spam bots
    website: [''],
  });

  constructor() {
    // The form is replaced by a shorter thank-you box, so bring it into view (below the sticky
    // header) and move focus to it for keyboard and screen reader users.
    effect(() => {
      const notice = this.successNotice()?.nativeElement;
      if (!notice) return;
      notice.scrollIntoView({ block: 'center' });
      notice.focus({ preventScroll: true });
    });
  }

  protected invalid(control: 'name' | 'email' | 'phone' | 'subject' | 'message'): boolean {
    const field = this.form.controls[control];
    return field.invalid && (field.touched || this.submitted());
  }

  /** Start loading reCAPTCHA as soon as the visitor interacts with the form. */
  protected preloadRecaptcha(): void {
    this.recaptcha.preload(this.siteKey());
  }

  protected async submit(): Promise<void> {
    if (!this.enabled() || this.state() === 'sending') return;
    this.submitted.set(true);
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const { website, ...fields } = this.form.getRawValue();
    if (website) {
      // Bot: pretend it worked
      this.state.set('sent');
      return;
    }

    this.state.set('sending');
    try {
      const recaptchaToken = await this.recaptcha.execute(this.siteKey(), 'contact');
      // text/plain keeps this a "simple" CORS request (Apps Script web apps do not answer preflights)
      const response = await fetch(this.endpoint(), {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ ...fields, recaptchaToken }),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const result = (await response.json()) as ContactResponse;
      if (!result.ok) {
        this.errorMessage.set(ERROR_MESSAGES[result.error ?? ''] ?? DEFAULT_ERROR);
        this.state.set('error');
        return;
      }
      this.state.set('sent');
      this.form.reset();
      this.submitted.set(false);
    } catch {
      this.errorMessage.set(DEFAULT_ERROR);
      this.state.set('error');
    }
  }

  protected writeAnother(): void {
    this.state.set('idle');
  }
}
