import type { CardGuidance } from '../card-guidance';
import type { TeachingCard } from '../types';

export interface CardSource {
  author: string;
  title: string;
  url: string;
  license: 'CC BY 4.0' | 'CC BY-SA 4.0' | 'OGL v3.0';
  translated?: boolean;
}

export interface CardEntry extends CardGuidance, Pick<TeachingCard, 'id' | 'title' | 'aliases' | 'passage'> {
  source: CardSource;
  section: string;
}
