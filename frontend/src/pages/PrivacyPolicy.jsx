import React from 'react';
import { Link } from 'react-router-dom';
import LegalPage, { List } from '@/components/LegalPage';
import { openCookieSettings } from '@/lib/consent';

// NOTE: written for the prototype. Have it reviewed by a lawyer and name a Grievance Officer
// before going live (see PRODUCTION_CHECKLIST.md).
const CONTACT_EMAIL = 'contact@vaquah.in';
const CONTACT_PHONE = '+91 99999 99999';

const sections = [
  {
    id: 'who-we-are',
    title: 'Who we are',
    body: (
      <>
        <p>VaquaH ("VaquaH", "we", "us") sells air conditioners and provides AC installation, repair and maintenance services in Vadodara, Gujarat, through www.vaquah.in.</p>
        <p>This policy explains what personal data we collect, why, who we share it with, how long we keep it and the choices you have. It is written to meet India's Digital Personal Data Protection Act, 2023 (DPDP Act) and the Information Technology Act, 2000.</p>
      </>
    ),
  },
  {
    id: 'what-we-collect',
    title: 'What we collect',
    body: (
      <>
        <p><strong>Information you give us</strong></p>
        <List items={[
          'Account details: name, email address and, if you sign in with Google, your profile photo.',
          'Order and booking details: name, phone number, delivery or service address (street, area, city, state, PIN code), preferred date and time, and notes about your AC.',
          'Messages to our AI assistant (typed chat and voice commands) and messages you send through the contact form.',
          'Reviews and ratings you post.',
        ]} />
        <p><strong>Information collected automatically</strong></p>
        <List items={[
          'Technical data needed to run the site: IP address, browser and device type, and error logs.',
          'Only if you accept analytics cookies: how you use our pages (clicks, taps, scrolling and mouse movement), collected by Microsoft Clarity. See section 5.',
        ]} />
        <p><strong>Payments</strong> are handled by Razorpay. We never see or store your card number, UPI PIN, CVV or net-banking password. We keep only the payment reference, amount and status.</p>
      </>
    ),
  },
  {
    id: 'how-we-use',
    title: 'How we use it',
    body: (
      <List items={[
        'To create and secure your account.',
        'To process orders, collect payments, deliver products and send technicians to your address.',
        'To contact you about your order or booking (calls, SMS, email or WhatsApp).',
        'To answer your questions through the AI assistant and to improve its answers.',
        'With your consent, to understand which parts of the site are confusing so we can improve them.',
        'To prevent fraud and misuse, and to meet legal, tax and accounting duties.',
      ]} />
    ),
  },
  {
    id: 'ai-assistant',
    title: 'AI chat and voice assistant',
    body: (
      <>
        <p>The chat and voice assistant is available after you sign in.</p>
        <List items={[
          'Your messages are sent to third-party AI model providers (such as Groq, Cloudflare Workers AI and OpenRouter) to generate a reply. We send only your message and recent conversation, not your account details.',
          'Voice commands are sent as audio to a speech-to-text service (Groq Whisper) to convert them to text. We do not keep the audio.',
          'Conversation text is stored in our database, linked to your account, so we can provide support and improve the assistant. Questions it could not answer are kept so we can add the missing information.',
          'Your recent chats are also saved on your own device for 30 days so you can continue them. You can delete them at any time from the chat history panel.',
          'Air Click (hands-free gesture mode) processes your camera image entirely in your browser. No camera images leave your device.',
        ]} />
        <p>Do not share card details, OTPs or passwords in the chat. The assistant will never ask for them.</p>
      </>
    ),
  },
  {
    id: 'cookies-analytics',
    title: 'Cookies and analytics',
    body: (
      <>
        <p>We use strictly necessary storage (for sign-in, your cart and your cookie choice) without asking, because the site cannot work without it.</p>
        <p>With your permission only, we use <strong>Microsoft Clarity</strong> to see heatmaps and anonymous session replays of how pages are used. Text you type, addresses, chats, your dashboard and admin pages are masked and not recorded. Clarity data is not used for advertising. Microsoft processes this data under its own privacy statement.</p>
        <p>You can change your choice at any time: <button type="button" onClick={openCookieSettings} className="font-medium text-cool-dark underline underline-offset-2">open cookie settings</button>. Details are in our <Link to="/cookie-policy" className="font-medium text-cool-dark underline underline-offset-2">Cookie Policy</Link>.</p>
      </>
    ),
  },
  {
    id: 'sharing',
    title: 'Who we share it with',
    body: (
      <>
        <p>We do not sell your personal data. We share it only as needed with:</p>
        <List items={[
          'Our technicians and delivery partners, who need your name, phone number and address to do the job.',
          'Service providers acting on our behalf: Google Firebase (accounts and database), Vercel (website hosting), Razorpay (payments), AI model and speech providers (assistant), and Microsoft Clarity (analytics, only with consent).',
          'Government authorities, when the law requires it.',
        ]} />
        <p>Some of these providers may store data outside India. Where they do, they are bound by contract to protect it.</p>
      </>
    ),
  },
  {
    id: 'retention',
    title: 'How long we keep it',
    body: (
      <List items={[
        'Account data: while your account is active, and deleted within 90 days after you ask us to close it.',
        'Orders, invoices and payment records: as long as tax and accounting laws require (generally up to 8 years).',
        'Assistant conversations: while your account is active. You can ask us to delete them at any time.',
        'Analytics (only with consent): session replays for about 30 days and aggregated heatmaps for up to 13 months, as set by Microsoft Clarity.',
      ]} />
    ),
  },
  {
    id: 'your-rights',
    title: 'Your rights',
    body: (
      <>
        <p>Under the DPDP Act you can:</p>
        <List items={[
          'Ask what personal data we hold about you and how we use it.',
          'Ask us to correct, complete, update or delete it.',
          'Withdraw consent at any time (for example, turn off analytics in cookie settings). This does not affect anything done before you withdrew it.',
          'Nominate someone to exercise these rights for you if you are unable to.',
          'Complain to our Grievance Officer, and if you are not satisfied, to the Data Protection Board of India.',
        ]} />
        <p>To make a request, email {CONTACT_EMAIL} from the address on your account. We reply within 30 days.</p>
      </>
    ),
  },
  {
    id: 'security',
    title: 'Security',
    body: <p>We use HTTPS everywhere, sign-in through Google Firebase, server-side checks on every order and payment, and access controls on our database. No method is completely secure, so please keep your password private and tell us straight away if you notice anything suspicious.</p>,
  },
  {
    id: 'children',
    title: 'Children',
    body: <p>Our services are meant for adults. If you are under 18, please use the site with a parent or guardian. We do not knowingly collect data from children without verifiable parental consent.</p>,
  },
  {
    id: 'changes',
    title: 'Changes to this policy',
    body: <p>If we change this policy, we will update the date at the top of this page. If a change affects how we use data you have already given us, we will tell you on the site or by email before it takes effect.</p>,
  },
  {
    id: 'contact',
    title: 'Contact and grievances',
    body: (
      <>
        <p><strong>Grievance Officer, VaquaH</strong><br />Vadodara, Gujarat 390023, India<br />Email: <a href={`mailto:${CONTACT_EMAIL}`} className="font-medium text-cool-dark underline underline-offset-2">{CONTACT_EMAIL}</a><br />Phone: {CONTACT_PHONE}</p>
        <p>We acknowledge complaints within 48 hours and aim to resolve them within 30 days.</p>
      </>
    ),
  },
];

const PrivacyPolicy = () => (
  <LegalPage
    path="/privacy-policy"
    title="Privacy Policy"
    updated="28 November 2026"
    summary="We collect what we need to sell, deliver and service your AC, we never sell your data, and analytics run only if you allow them. The sections below explain the details."
    sections={sections}
  />
);

export default PrivacyPolicy;
