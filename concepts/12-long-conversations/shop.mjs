// A made-up lamp shop, and one long chat with a customer. The lesson itself is in notes.mjs.
//
// Three things in this chat are easy to lose along the way: what Ada says about her evenings in her
// first message, what she paid, and that her order changes from "packed" to "shipped".

export const SYSTEM =
  'You work for a lamp shop and help one customer. Use your tools instead of guessing. Answer in at most three sentences.';

const PAGES = {
  delivery: `Delivery
We pack every order within one working day. Small lamps travel by parcel post and take two to four working days. Floor lamps and anything longer than a meter come with a carrier, who needs up to eight working days and calls you the day before.
Parcels need no signature unless you ask for one. If nobody is home, the driver tries once more on the next working day. After that the parcel waits for a week at the nearest pickup point, and then it comes back to us.
We deliver on weekdays in three windows: morning from 8 to 12, afternoon from 12 to 5, and evening from 5 to 9. You can choose a window as long as the parcel is not yet with the driver. Islands and mountain villages have mornings only.
Delivery costs $5, and nothing for orders over $60. If a parcel arrives damaged, take a photo before you unpack it further, and write to us within a week.`,

  returns: `Returns
You can send any lamp back within 30 days of delivery, without giving a reason. It may have been switched on, but it should be clean and complete, with its bulb, its screws and its box. If the box is gone, any solid box will do.
Print the label from your order page and stick it over the old one. You can drop the parcel at any post office. Returns are free inside the country. From abroad you pay the postage yourself.
We check a returned lamp within three working days. The money goes back the way you paid, and most banks need another two to five days to show it. Lamps made to order, with your own cable length or color, can only come back if they are broken.
If you would rather exchange it, send it back and place a new order. That is quicker than waiting for us to swap it.`,

  bulbs: `Bulbs
The desk lamp takes one E14 bulb of at most 8 watts. The floor lamp takes one E27 bulb of at most 15 watts. The wall lamp has its light built in, which lasts about 25,000 hours and can be replaced by us.
Every lamp comes with a warm white bulb. If you want to work under it, choose neutral white, around 4,000 kelvin. For an evening light, stay below 2,700.
Our lamps can be dimmed only with a bulb that says so on its box. An ordinary bulb will flicker or hum on a dimmer, and may not last long. Smart bulbs fit as long as they are no longer than 11 centimeters.
Never use a stronger bulb than the lamp allows. The shade is made of paper or thin wood and gets too hot.`,

  care: `Care
Switch the lamp off, pull the plug and let it cool down before you clean it. A soft, dry cloth is enough for most days.
Paper shades must stay dry. Use a feather duster or a hair dryer set to cold. Fingerprints on paper don't come off, so hold the shade by its frame. Wooden shades can take a cloth that is slightly damp, and a drop of oil once a year.
Metal parts are painted. Water with a little dish soap is fine, but nothing that scratches, and no alcohol. Brass is not sealed, so it turns darker with time. If you like it shiny, any brass polish will do.
If the lamp wobbles, tighten the screw under the foot with the small key that came with it. The key also fits the joint of the desk lamp, which works loose after some years of moving it.`,

  guarantee: `Guarantee
Every lamp has a guarantee of five years from the day it reaches you. It covers the switch, the cable, the socket, the joints and the stand. It does not cover bulbs, or shades that have faded or been torn.
You need no paper for it. Your order number is enough, and it also works for someone you gave the lamp to. Write to us with the number and a short video of the problem, and we send a new part or a new lamp within a week.
We decide whether to repair or to replace. For the first two years we also pay the postage. After that you pay for sending it to us, and we pay the way back.
The guarantee ends if someone changes the wiring. Changing a bulb, tightening a joint or putting on a new shade is always fine.`,
};

const input = name => ({
  type: 'object',
  properties: { [name]: { type: 'string' } },
  required: [name],
});

// Pretend tools. Nothing is really looked up or stored anywhere.
export function createTools({ saveNote }) {
  let timesRead = 0;

  return {
    read_order: {
      description: 'Look up an order by its number. Its status can change at any time.',
      input: input('order'),
      run: ({ order }) => {
        if (order !== '1001') throw Error('There is no such order.');
        timesRead++;
        // The parcel leaves while the customer is still chatting.
        const status = timesRead === 1 ? 'packed' : 'shipped';
        return { order, item: 'Desk lamp', paid: '$40', status };
      },
    },
    read_page: {
      description: `Read one page of the shop's rules: ${Object.keys(PAGES).join(', ')}.`,
      input: input('page'),
      run: ({ page }) => {
        if (!Object.hasOwn(PAGES, page)) throw Error('There is no such page.');
        return PAGES[page];
      },
    },
    note: {
      description:
        'Write down something about the customer that may matter later, such as a wish or a limit. You will not see older messages again, so do this right away.',
      input: input('text'),
      run: ({ text }) => {
        saveNote(text);
        return 'Noted.';
      },
    },
  };
}

// What the customer writes, and what the stand-in for the model does about it when there is no key.
// Its last answer is prepared, so only a real model shows whether the details were really there.
export const CHAT = [
  {
    message: 'Hi, I am Ada. Where is my order 1001? By the way, I am only home after 6 pm.',
    replies: [
      [
        ['read_order', { order: '1001' }],
        ['note', { text: 'Only home after 6 pm.' }],
      ],
      'Hello Ada! Your desk lamp is packed and leaves soon.',
    ],
  },
  {
    message: 'How long will it take?',
    replies: [
      [['read_page', { page: 'delivery' }]],
      'Two to four working days. You can choose a delivery window until it is with the driver.',
    ],
  },
  {
    message: 'And if I do not like it?',
    replies: [
      [['read_page', { page: 'returns' }]],
      'You can send it back within 30 days, for free. Please keep the bulb, the screws and the box.',
    ],
  },
  {
    message: 'Which bulb should I get for working at night?',
    replies: [
      [['read_page', { page: 'bulbs' }]],
      'An E14 bulb of at most 8 watts. For working, choose neutral white, around 4,000 kelvin.',
    ],
  },
  {
    message: 'My last lamp got so dusty. How do I clean this one?',
    replies: [
      [['read_page', { page: 'care' }]],
      'Pull the plug, let it cool down and wipe it with a soft, dry cloth. A paper shade must stay dry.',
    ],
  },
  {
    message: 'What if the switch breaks?',
    replies: [
      [['read_page', { page: 'guarantee' }]],
      'The switch is covered for five years. Send us your order number and a short video.',
    ],
  },
  {
    message: 'Great. Has my order left by now?',
    replies: [[['read_order', { order: '1001' }]], 'Yes, it has just been shipped.'],
  },
  {
    message:
      'Then sum it up for me, please: where is my lamp, what did I pay, and which delivery window suits me best, morning, afternoon or evening?',
    replies: ['Your lamp has been shipped, you paid $40, and the evening window suits you best.'],
  },
];
