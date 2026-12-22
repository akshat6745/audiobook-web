import React from "react";
import { Link } from "react-router-dom";
import { API_BASE_URL } from "../services/api";
import SiteFooter from "../components/SiteFooter";

const Section: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => (
  <section className="mt-10">
    <h2 className="font-serif text-2xl font-semibold">{title}</h2>
    <div className="mt-3 space-y-3 leading-relaxed text-lamp-text/85">{children}</div>
  </section>
);

const A: React.FC<{ href: string; children: React.ReactNode }> = ({ href, children }) => (
  <a href={href} target="_blank" rel="noreferrer" className="text-lamp-primary underline underline-offset-4">
    {children}
  </a>
);

/** What the beta includes, what is AI-made, and the credits the voices need. Public: no sign-in. */
const AboutPage: React.FC = () => (
  <div className="mx-auto max-w-2xl px-5 pb-10 pt-16 sm:px-8">
    <Link to="/novels" className="text-sm text-lamp-muted hover:text-lamp-primary">
      ← Speaking Books
    </Link>
    <h1 className="mt-6 font-serif text-5xl font-semibold tracking-tight">About the beta</h1>
    <p className="mt-4 leading-relaxed text-lamp-muted">
      Speaking Books is in beta. Some features cover only a few books, and things may change or break.
    </p>

    <Section title="Voices">
      <p>
        Full-cast character voices are available on selected titles only, with up to 10 character
        voices plus the narrator. They are planned for the Pro plan.
      </p>
      <p>Every other book plays with standard AI voices, made in real time as you listen.</p>
    </Section>

    <Section title="Ask the book">
      <p>Free accounts get 5 questions a day. Higher limits are coming with Pro.</p>
      <p>At busy times you may be asked to try again in a minute.</p>
    </Section>

    <Section title="Made with AI">
      <p>
        All voices are AI-generated. Recaps, character lists and answers are written by AI too, and
        can be wrong.
      </p>
      <p>
        The small names under paragraphs show who is speaking. They are AI estimates, not part of
        the book, and you can turn them off at the top of a chapter.
      </p>
    </Section>

    <Section title="Your books">
      <p>
        Only upload books you have the right to use. Your uploads are private to your account. The
        books everyone can see are classics from the public domain.
      </p>
    </Section>

    <Section title="Privacy">
      <p>
        Read the <A href={`${API_BASE_URL}/privacy`}>privacy policy</A>, or{" "}
        <A href={`${API_BASE_URL}/delete-account`}>delete your account</A> at any time.
      </p>
    </Section>

    <Section title="Credits">
      <p>
        Full-cast voices: <A href="https://fish.audio">Built with Fish Audio</A>.
      </p>
      <p>
        The full-cast narrator is an AI voice based on speaker 6097 of the{" "}
        <A href="https://www.openslr.org/109/">Hi-Fi Multi-Speaker English TTS Dataset</A> (Bakhturina
        et al.), used under <A href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</A>. The
        recording was changed to make the voice, and its speaker does not endorse Speaking Books.
      </p>
    </Section>

    <SiteFooter />
  </div>
);

export default AboutPage;
