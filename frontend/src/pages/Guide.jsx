import React from 'react';
import { Link } from 'react-router-dom';
import { Mic, Hand, X } from 'lucide-react';
import Navbar from '@/components/Navbar';
import Footer from '@/components/Footer';
import PageHeader from '@/components/PageHeader';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { WAKE_EXAMPLES, WAKE_WITH_COMMAND_EXAMPLE } from '@/services/voice/wakeWord';
import { GESTURES, GestureGlyph } from '@/components/assistant/GestureController';

// What the voice assistant can do. Keep in step with backend/services/agentService.js.
const VOICE_EXAMPLES = [
  ['Find things', '"Show me 1.5 ton split ACs", "Search for inverter AC", "Open the services page"'],
  ['Book a technician', '"Book a gas refill for tomorrow evening". It opens the booking form and fills it in with you, one question at a time.'],
  ['Use the screen you are on', '"Switch to express shipping", "Pick the 4 PM slot", "Add this to the cart", "Press continue"'],
  ['Ask questions', '"What does a gas refill cost?", "Do you service Vadodara?", "What is the warranty on repairs?"'],
  ['Move around', '"Scroll down", "Go to the top", "Go back", "Open my cart", "Show my orders"'],
  ['Finish', '"Thanks, close" or "Stop listening". Or press the red cross, or Escape.'],
];

const Step = ({ n, title, children }) => (
  <li className="grid grid-cols-[36px_minmax(0,1fr)] gap-4 border-t border-line py-6">
    <span className="font-serif text-2xl leading-none text-ink">{n}</span>
    <div>
      <p className="text-lg font-medium text-ink">{title}</p>
      <div className="mt-1.5 text-[15px] leading-relaxed text-mute">{children}</div>
    </div>
  </li>
);

const Guide = () => (
  <div className="flex min-h-screen flex-col bg-paper">
    <Navbar />
    <main className="flex-1">
      <PageHeader title="Voice & Air Click guide" eyebrow="Hands-free">
        Talk to the site or control it with your hand in front of the camera. Both are for signed-in customers
        and run only while you have them switched on.
      </PageHeader>

      <div className="container-custom py-12 sm:py-16">
        <Tabs defaultValue="voice" className="w-full">
          <TabsList className="mb-10 inline-flex h-auto rounded-full border border-line bg-white p-1">
            <TabsTrigger value="voice" className="rounded-full px-5 py-2.5 text-[15px] data-[state=active]:bg-ink data-[state=active]:text-white">
              <Mic className="mr-2 h-4 w-4" /> Voice assistant
            </TabsTrigger>
            <TabsTrigger value="gesture" className="rounded-full px-5 py-2.5 text-[15px] data-[state=active]:bg-ink data-[state=active]:text-white">
              <Hand className="mr-2 h-4 w-4" /> Air Click
            </TabsTrigger>
          </TabsList>

          <TabsContent value="voice" className="mt-0">
            <div className="grid gap-14 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
              <section>
                <h2 className="text-3xl text-ink sm:text-4xl">Start talking</h2>
                <ol className="mt-6">
                  <Step n="1" title="Say a wake phrase, or click the microphone">
                    <div className="mt-1 flex flex-wrap gap-2">
                      {WAKE_EXAMPLES.map((w) => (
                        <span key={w} className="rounded-full border border-line bg-white px-3 py-1 text-sm text-ink">"{w}"</span>
                      ))}
                    </div>
                    <p className="mt-3">
                      Or click <Mic className="inline h-4 w-4 align-[-2px]" /> in the top bar. Both start the same assistant.
                    </p>
                  </Step>
                  <Step n="2" title="Ask in the same breath if you like">
                    "{WAKE_WITH_COMMAND_EXAMPLE}" opens the assistant and does it straight away. Say only the wake phrase and it
                    greets you and waits.
                  </Step>
                  <Step n="3" title="Talk normally">
                    It listens while the circle is blue and answers out loud. Speak over it to interrupt. Tap the
                    microphone button to mute yourself.
                  </Step>
                  <Step n="4" title="End it">
                    Press the red <X className="inline h-4 w-4 align-[-2px]" /> or Escape, or say "close". It stops at once,
                    including anything it was about to say or do.
                  </Step>
                </ol>
              </section>

              <section>
                <h2 className="text-3xl text-ink sm:text-4xl">What you can ask</h2>
                <dl className="mt-6 border-b border-line">
                  {VOICE_EXAMPLES.map(([title, text]) => (
                    <div key={title} className="grid gap-1 border-t border-line py-5 sm:grid-cols-[180px_minmax(0,1fr)] sm:gap-6">
                      <dt className="font-medium text-ink">{title}</dt>
                      <dd className="text-[15px] leading-relaxed text-mute">{text}</dd>
                    </div>
                  ))}
                </dl>
                <div className="mt-8 rounded-sm bg-white p-5 text-[15px] leading-relaxed text-mute">
                  <p className="font-medium text-ink">Privacy</p>
                  <p className="mt-1">
                    Listening for the wake phrase uses your browser's speech recognition, only while you're signed in, the
                    assistant is closed and this tab is open in front of you. Turn it off any time from your account menu:
                    Listen for "Hey VaquaH". The assistant never asks for card numbers, UPI PINs or OTPs; payment always
                    happens on Razorpay's own screen.
                  </p>
                </div>
              </section>
            </div>
          </TabsContent>

          <TabsContent value="gesture" className="mt-0">
            <div className="grid gap-14 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
              <section>
                <h2 className="text-3xl text-ink sm:text-4xl">Turn it on</h2>
                <ol className="mt-6">
                  <Step n="1" title="Click the hand in the top bar">
                    <Hand className="inline h-4 w-4 align-[-2px]" /> Air Click asks for the camera the first time. The camera
                    runs only while Air Click is on, and the video never leaves your device.
                  </Step>
                  <Step n="2" title="Hold your hand up">
                    About an arm's length from the camera, palm facing it, in good light. A cursor appears when your hand
                    is found.
                  </Step>
                  <Step n="3" title="Turn it off">
                    Click the hand again, or the close button on the Air Click bar in the bottom-left corner. The same bar can show these gestures.
                  </Step>
                </ol>
              </section>

              <section>
                <h2 className="text-3xl text-ink sm:text-4xl">Gestures</h2>
                <ul className="mt-6 border-b border-line">
                  {GESTURES.map((g) => (
                    <li key={g.kind} className="grid grid-cols-[52px_minmax(0,1fr)] items-start gap-4 border-t border-line py-5">
                      <span className="grid h-12 w-12 place-items-center rounded-full bg-cool-tint text-cool-dark">
                        <GestureGlyph kind={g.kind} />
                      </span>
                      <div>
                        <p className="font-medium text-ink">{g.title}</p>
                        <p className="mt-1 text-[15px] leading-relaxed text-mute">{g.body}</p>
                      </div>
                    </li>
                  ))}
                </ul>
                <div className="mt-8 rounded-sm bg-white p-5 text-[15px] leading-relaxed text-mute">
                  <p className="font-medium text-ink">If it misses</p>
                  <ul className="mt-1 list-disc space-y-1 pl-5">
                    <li>Keep your hand inside the middle of the camera view; you don't need to reach the edges.</li>
                    <li>For a swipe, open your hand fully and make one quick sweep, about a third of the view wide.</li>
                    <li>Back works when there is a page to go back to; forward only after you've gone back.</li>
                    <li>Bright light behind you makes your hand hard to see.</li>
                  </ul>
                </div>
              </section>
            </div>
          </TabsContent>
        </Tabs>

        <p className="mt-16 text-sm text-mute">
          Something not working? <Link to="/contact" className="text-ink underline underline-offset-4">Tell us</Link>.
        </p>
      </div>
    </main>
    <Footer />
  </div>
);

export default Guide;
