// Home page in Spanish and English. The rest of the app stays in Chilean Spanish for now:
// only the landing, the header and the simulation switch language.

export type Lang = 'es' | 'en';
export const LANGS: readonly Lang[] = ['es', 'en'];
export const LANG_COOKIE = 'lang';

export function toLang(value: string | undefined | null): Lang {
  return value === 'en' ? 'en' : 'es';
}

type Faq = { q: string; a: string };
type Step = { label: string; status: string; detail: string };

export type HomeCopy = {
  htmlLang: string;
  description: string;
  eyebrow: string;
  title: [string, string];
  lead: string;
  sell: string;
  how: string;
  faqTitle: string;
  faq: Faq[];
  nav: { how: string; sell: string; back: string; home: string; main: string; language: string };
  account: { login: string; mine: string; yours: string };
  preview: { title: string; noMoney: string; item: string; nodes: [string, string, string]; buyer: string; seller: string; stepsLabel: string; steps: [Step, Step, Step] };
};

export const HOME: Record<Lang, HomeCopy> = {
  es: {
    htmlLang: 'es-CL',
    description:
      'Compra y vende con desconocidos, en persona o por chat, sin que nadie se arriesgue: el comprador paga, la plata queda guardada aparte y le llega al vendedor cuando los dos aceptan.',
    eyebrow: 'Para comprar y vender con desconocidos',
    title: ['Ni pagas a ciegas.', 'Ni entregas gratis'],
    lead:
      'Para quienes compran y venden: un celular usado que entregas en persona o un archivo que mandas por chat. Compartes un link, el comprador paga y la plata queda guardada aparte hasta que los dos aceptan. Si no cierran el trato, se le devuelve.',
    sell: 'Vender algo',
    how: 'Cómo funciona',
    faqTitle: 'Cómo funciona',
    faq: [
      { q: '¿Qué puedo vender?', a: 'Cosas que entregas en persona, como un celular, una bicicleta o una consola. Y también archivos de hasta 50 MB, como música, fotos, diseños, videos o informes.' },
      { q: '¿Cómo me compra la otra persona?', a: 'Le mandas el link por chat o le muestras el QR. Entra con su email y paga, sin instalar nada. Si es en persona, propone dónde y cuándo juntarse, y tú aceptas.' },
      { q: '¿Cómo sabe el comprador que es lo que dices?', a: 'En persona, lo revisa en la junta antes de aceptar. Si es un archivo, antes de pagar ve una muestra y una nota de nuestro revisor con inteligencia artificial, que abrió el archivo completo y le dice si calza con tu descripción.' },
      { q: '¿Cuándo me llega la plata?', a: 'Cuando los dos tocan Aceptar: uno acepta y el otro tiene 5 segundos para aceptar también. En persona lo hacen en la junta, con el producto en la mano. Si es un archivo, en ese momento se desbloquea la descarga.' },
      { q: '¿Y si algo sale mal?', a: 'Mientras no cierren el trato, el comprador puede cancelar y le devolvemos todo. Si el vendedor no acepta la junta, o nunca cierran el trato, se le devuelve la plata al comprador.' },
      { q: '¿Quién tiene la plata mientras tanto?', a: 'Nadie. Queda guardada aparte, con reglas que ni nosotros podemos saltarnos: solo puede ir al comprador o al vendedor.' },
    ],
    nav: { how: 'Cómo funciona', sell: 'Vender', back: 'Volver al inicio', home: 'Closeby, inicio', main: 'Navegación principal', language: 'Idioma' },
    account: { login: 'Entrar', mine: 'Mi cuenta', yours: 'Tu cuenta' },
    preview: {
      title: 'Simulación: trato en persona',
      noMoney: 'Sin plata real',
      item: 'Audífonos con cancelación de ruido',
      nodes: ['Comprador', 'Closeby', 'Vendedor'],
      buyer: 'comprador',
      seller: 'vendedor',
      stepsLabel: 'Etapas del trato de ejemplo',
      steps: [
        { label: 'Pago', status: 'Plata reservada', detail: 'El comprador paga al reservar. La plata queda protegida y el vendedor todavía no la recibe.' },
        { label: 'Acuerdo', status: 'Los dos aceptan', detail: 'Se juntan y los dos tocan Aceptar: cuando uno acepta, el otro tiene 5 segundos.' },
        { label: 'Listo', status: 'Trato hecho', detail: 'El producto pasa al comprador y la plata al vendedor, en el mismo momento.' },
      ],
    },
  },
  en: {
    htmlLang: 'en',
    description:
      'Buy and sell with strangers, in person or over chat, with no one taking the risk: the buyer pays, the money is held apart, and the seller gets it when both accept.',
    eyebrow: 'For buying and selling with strangers',
    title: ["Don't pay blind.", "Don't hand it over for free"],
    lead:
      "For anyone who buys and sells: a used phone you hand over in person, or a file you send over chat. Share a link, the buyer pays, and the money is held apart until you both accept. If you never close the deal, the buyer gets it back.",
    sell: 'Sell something',
    how: 'How it works',
    faqTitle: 'How it works',
    faq: [
      { q: 'What can I sell?', a: 'Things you hand over in person, like a phone, a bike or a game console. And files up to 50 MB, like music, photos, designs, videos or reports.' },
      { q: 'How does the other person buy?', a: 'Send them the link over chat or show them the QR code. They log in with their email and pay, with nothing to install. For an in-person sale, they propose where and when to meet, and you accept.' },
      { q: 'How does the buyer know it is what you say?', a: 'In person, they check it at the meeting before accepting. For a file, before paying they see a preview and a note from our AI reviewer, which opened the whole file and tells them whether it matches your description.' },
      { q: 'When do I get the money?', a: 'When you both tap Accept: one accepts and the other has 5 seconds to accept too. In person you do it at the meeting, with the item in hand. For a file, that is also when the download unlocks.' },
      { q: 'What if something goes wrong?', a: 'Until you close the deal, the buyer can cancel and gets everything back. If the seller does not accept the meeting, or you never close the deal, the money goes back to the buyer.' },
      { q: 'Who holds the money in the meantime?', a: 'Nobody. It is held apart, under rules not even we can bypass: it can only go to the buyer or the seller.' },
    ],
    nav: { how: 'How it works', sell: 'Sell', back: 'Back to home', home: 'Closeby, home', main: 'Main navigation', language: 'Language' },
    account: { login: 'Log in', mine: 'My account', yours: 'Your account' },
    preview: {
      title: 'Simulation: an in-person deal',
      noMoney: 'No real money',
      item: 'Noise-cancelling headphones',
      nodes: ['Buyer', 'Closeby', 'Seller'],
      buyer: 'buyer',
      seller: 'seller',
      stepsLabel: 'Stages of the example deal',
      steps: [
        { label: 'Payment', status: 'Money on hold', detail: 'The buyer pays when booking. The money is protected and the seller does not have it yet.' },
        { label: 'Agreement', status: 'Both accept', detail: 'They meet and both tap Accept: when one accepts, the other has 5 seconds.' },
        { label: 'Done', status: 'Deal closed', detail: 'The item goes to the buyer and the money to the seller, at the same moment.' },
      ],
    },
  },
};
