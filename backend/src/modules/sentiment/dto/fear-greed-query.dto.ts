import { OptionalIntRange } from '../../../common/validators';

export class FearGreedQueryDto {
  @OptionalIntRange(1, 60) days?: number;
}
