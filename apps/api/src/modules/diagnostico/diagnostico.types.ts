export type MensagemChat = {
  role: 'user' | 'assistant';
  content:
    | string
    | Array<
        | { type: 'text'; text: string }
        | {
            type: 'image';
            source: { type: 'url'; url: string };
          }
      >;
  timestamp: string;
};

