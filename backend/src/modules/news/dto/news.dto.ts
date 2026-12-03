import { IntParam, OptionalEnum, OptionalIntRange, OptionalSymbolField, OptionalTextField } from '../../../common/validators';
import { NEWS_FEEDS } from '../news.types';

export const NEWS_SENTIMENTS = ['positive', 'neutral', 'negative'] as const;
export type NewsSentimentName = (typeof NEWS_SENTIMENTS)[number];

/** GET /news */
export class NewsListQueryDto {
  @OptionalTextField(1, 100) cursor?: string;
  @OptionalIntRange(1, 50) limit?: number;
  @OptionalSymbolField() coin?: string;
  @OptionalEnum(NEWS_SENTIMENTS) sentiment?: NewsSentimentName;
  @OptionalEnum(NEWS_FEEDS.map((f) => f.id)) source?: string;
  @OptionalTextField(2, 200) q?: string;
}

export class NewsIdParamDto {
  @IntParam() id!: number;
}
