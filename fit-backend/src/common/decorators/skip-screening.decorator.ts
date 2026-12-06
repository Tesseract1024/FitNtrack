import { SetMetadata } from '@nestjs/common';

export const SKIP_SCREENING_KEY = 'skip_screening_check';

/** Marks a controller or route handler as accessible before health screening is cleared. */
export const SkipScreeningCheck = () => SetMetadata(SKIP_SCREENING_KEY, true);
