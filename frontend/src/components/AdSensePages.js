import React, { useEffect } from 'react';

const LAST_UPDATED = 'January 2, 2027';

function PageMeta({ title, description }) {
  useEffect(() => {
    document.title = title;
    let meta = document.querySelector('meta[name="description"]');
    if (!meta) {
      meta = document.createElement('meta');
      meta.name = 'description';
      document.head.appendChild(meta);
    }
    meta.setAttribute('content', description);
  }, [title, description]);
  return null;
}

function InfoLayout({ title, description, children }) {
  return (
    <main className="info-page">
      <PageMeta title={title + ' | ExPYQ'} description={description} />
      <p className="eyebrow">EXP YQ • INFORMATION</p>
      <h1>{title}</h1>
      <p className="updated">Last updated: {LAST_UPDATED}</p>
      {children}
    </main>
  );
}

export function AboutPage() {
  return (
    <InfoLayout title="About ExPYQ" description="Learn about ExPYQ, an educational resource for finding and downloading previous year question papers for competitive examinations.">
      <p>ExPYQ is an independent educational platform created to help students and exam aspirants find and practise with previous year question papers (PYQs). We organise available papers by examination and category so learners can discover relevant practice material more easily.</p>
      <p>Question papers available on ExPYQ are gathered from multiple sources, which may include publicly accessible websites, educational resources, archives and materials shared by contributors. We bring these resources together for educational reference and exam practice. The source and availability of individual papers may vary; where source information is available, it should be considered alongside the paper. We do not claim ownership of third-party materials.</p>
      <h2>What you can find on ExPYQ</h2>
      <ul>
        <li>Previous year question papers organised by exam category and examination.</li>
        <li>Available question papers and PDF resources for revision and practice.</li>
        <li>Search and browsing features to help locate relevant papers.</li>
      </ul>
      <h2>Our approach</h2>
      <p>We aim to make exam preparation resources easier to discover. We work to keep website information clear and useful, and we encourage visitors to verify examination dates, notices, eligibility rules and other official information with the relevant examination authority.</p>
      <h2>Contact</h2>
      <p>For questions, corrections or feedback, email <a href="mailto:aatomar007@gmail.com">aatomar007@gmail.com</a>.</p>
    </InfoLayout>
  );
}

export function ContactPage() {
  return (
    <InfoLayout title="Contact Us" description="Contact the ExPYQ team for questions, corrections, feedback, or website-related enquiries.">
      <p>We welcome genuine questions, feedback and suggestions that can help improve ExPYQ. If you notice an incorrect paper title, broken link or other website issue, please contact us with the page URL and a short explanation.</p>
      <h2>Email</h2>
      <p><a href="mailto:aatomar007@gmail.com">aatomar007@gmail.com</a></p>
      <p>Please allow reasonable time for a response. Do not send passwords, payment card details or other confidential information by email.</p>
    </InfoLayout>
  );
}

export function PrivacyPolicyPage() {
  return (
    <InfoLayout title="Privacy Policy" description="Read how ExPYQ may collect, use and protect information, and how cookies and advertising services are handled.">
      <p>This Privacy Policy explains how ExPYQ handles information when you visit or use this website.</p>
      <h2>Information you provide</h2>
      <p>If you contact us by email, we receive the information you choose to include, such as your email address and message. We use it to respond to your enquiry and maintain website operations.</p>
      <h2>Automatically collected information</h2>
      <p>Like many websites, ExPYQ and its service providers may process technical information such as IP address, browser type, device information, pages visited, referring pages and approximate usage data. This information may be used for security, analytics, troubleshooting and improving the website.</p>
      <h2>Cookies and similar technologies</h2>
      <p>The website and third-party services may use cookies or similar technologies to remember preferences, understand site usage, measure performance and support advertising. You can manage or disable cookies through your browser settings. Some website features may not work as expected if cookies are disabled.</p>
      <h2>Google Analytics and Google AdSense</h2>
      <p>We may use Google Analytics to understand how visitors use the website. Google and other third-party vendors may use cookies to serve or measure advertisements based on a user's visits to this website or other websites. Google's use of advertising cookies enables Google and its partners to serve ads. Visitors can learn about and manage Google's advertising settings through Google's Ads Settings. Where required by applicable law, we will seek consent before using non-essential cookies or personalised advertising.</p>
      <p>Third-party advertising and analytics providers process data under their own privacy policies. ExPYQ does not control the data practices of those providers.</p>
      <h2>How information is used</h2>
      <ul><li>To operate, secure and maintain the website.</li><li>To respond to messages and feedback.</li><li>To understand website performance and improve content and navigation.</li><li>To display, measure and protect advertising where enabled.</li></ul>
      <h2>Sharing and retention</h2>
      <p>We do not sell personal information submitted directly to us. Information may be processed by hosting, analytics, security and advertising providers where necessary to provide their services, or disclosed when required by law. We retain enquiries only for as long as reasonably necessary for their purpose or legal obligations.</p>
      <h2>Children's privacy</h2>
      <p>ExPYQ is an educational information website and is not intended to knowingly collect personal information from children. A parent or guardian who believes a child has provided personal information may contact us.</p>
      <h2>Your choices and contact</h2>
      <p>You may control cookies through your browser and contact us with privacy questions or requests at <a href="mailto:aatomar007@gmail.com">aatomar007@gmail.com</a>. We may need to verify a request before acting on it.</p>
      <h2>Changes to this policy</h2>
      <p>We may update this policy when our practices or legal requirements change. The latest revision date will be shown at the top of this page.</p>
    </InfoLayout>
  );
}

export function TermsPage() {
  return (
    <InfoLayout title="Terms and Conditions" description="Terms governing access to and use of the ExPYQ educational question paper website.">
      <p>By accessing ExPYQ, you agree to these Terms and Conditions. If you do not agree, please stop using the website.</p>
      <h2>Educational purpose</h2>
      <p>ExPYQ provides an educational browsing resource for exam information and previous year question papers. Website content is provided for general information and practice. It is not an official examination authority and does not guarantee examination outcomes.</p>
      <h2>Accuracy and availability</h2>
      <p>We aim to keep information useful and accurate, but content may be incomplete, outdated or temporarily unavailable. Always verify official notifications, dates, eligibility, syllabus and results with the relevant examination authority.</p>
      <h2>Permitted use</h2>
      <p>You agree not to misuse the website, interfere with its operation, attempt unauthorised access, introduce malicious code, or use automated methods that place unreasonable load on the service.</p>
      <h2>Third-party material and links</h2>
      <p>Some resources or links may be hosted or provided by third parties. Their availability and terms are outside our control. Trademarks, logos and third-party materials belong to their respective owners. Their appearance does not imply endorsement or affiliation.</p>
      <h2>Intellectual property and concerns</h2>
      <p>Website design, original descriptions and site materials belong to their respective rights holders. If you believe material has been published in error or infringes your rights, email the page URL and relevant details to <a href="mailto:aatomar007@gmail.com">aatomar007@gmail.com</a> for review.</p>
      <h2>Disclaimer of warranties and limitation</h2>
      <p>The website is provided on an “as is” and “as available” basis to the extent permitted by law. We are not liable for losses arising from reliance on information, interruptions, third-party resources or events beyond our reasonable control.</p>
      <h2>Changes</h2>
      <p>We may revise these terms from time to time. Continued use after changes are published means you accept the updated terms.</p>
      <h2>Contact</h2>
      <p>Questions about these terms can be sent to <a href="mailto:aatomar007@gmail.com">aatomar007@gmail.com</a>.</p>
    </InfoLayout>
  );
}

export function DisclaimerPage() {
  return (
    <InfoLayout title="Disclaimer" description="Important educational, accuracy, affiliation and third-party content disclaimers for ExPYQ.">
      <h2>Educational information only</h2>
      <p>ExPYQ is an independent educational platform. Question papers and study resources published or linked on this website are collected from multiple sources, which may include publicly accessible websites, educational resources, archives and contributions from others. We organise these materials by examination and category to support students' learning, revision and practice. Sources and availability may differ for individual papers, and we do not claim ownership of third-party materials.</p>
      <p>All third-party content remains the property of its respective owner and may be subject to copyright or other applicable rights. If you are a rights holder or authorised representative and believe any material should be reviewed or removed, please contact us at <a href="mailto:aatomar007@gmail.com">aatomar007@gmail.com</a> with the relevant page URL and details. We will review genuine requests.</p>
      <p>Nothing on this website is a substitute for an official notification or communication from an examination authority.</p>
      <h2>No official affiliation</h2>
      <p>Unless expressly stated otherwise, ExPYQ is not affiliated with, endorsed by, or operated by any government department, recruitment board, examination body, university or other organisation mentioned on the website.</p>
      <h2>Accuracy and verification</h2>
      <p>We make reasonable efforts to present useful information, but we do not warrant that every page, answer, paper, date, link or description is complete, current or error-free. Please verify important details through official sources.</p>
      <h2>External links and documents</h2>
      <p>Links to external websites and third-party documents are provided for convenience. We do not control and are not responsible for their content, availability or privacy practices.</p>
      <h2>Sources of question papers</h2>
      <p>Question papers and related study resources available on ExPYQ are collected, compiled or linked from different places and sources. These may include publicly accessible websites, educational resources and materials shared by users or other contributors. ExPYQ brings such resources together for students' educational reference and practice. We do not claim ownership of third-party question papers or materials; copyright and other rights, where applicable, remain with their respective owners. Source details and availability may vary from paper to paper.</p>
      <p>If you are the owner or authorised representative of any material and have a concern about its publication, please email us at <a href="mailto:aatomar007@gmail.com">aatomar007@gmail.com</a> with the relevant URL and proof or details of your concern. We will review the request.</p>
      <h2>Copyright concerns</h2>
      <p>Names, logos and marks remain the property of their respective owners. If you are a rights holder and have a concern about material appearing on ExPYQ, contact <a href="mailto:aatomar007@gmail.com">aatomar007@gmail.com</a> with sufficient details so it can be reviewed.</p>
    </InfoLayout>
  );
}
