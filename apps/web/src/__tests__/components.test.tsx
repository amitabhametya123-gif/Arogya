import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import {
  CompletenessMeter,
  DisclaimerBanner,
  RatingBadge,
  ScoreRing,
} from '../components/domain/ScorePrimitives.js';
import { IngredientCard } from '../components/domain/AnalysisComponents.js';
import { LandingPage } from '../pages/landing/LandingPage.js';
import { NO_REFERENCE_TEXT, SCORE_DISCLAIMER } from '@arogya/shared';

describe('Core domain UI components', () => {
  it('renders ScoreRing with accessible label and numeric value', () => {
    render(<ScoreRing score={82} rating="EXCELLENT" />);
    expect(screen.getByText('82')).toBeInTheDocument();
    expect(screen.getByRole('img')).toHaveAttribute(
      'aria-label',
      expect.stringContaining('82 out of 100')
    );
  });

  it('renders RatingBadge with text label (never colour alone)', () => {
    render(<RatingBadge rating="POOR" />);
    expect(screen.getByText('Poor')).toBeInTheDocument();
  });

  it('renders mandatory disclaimer banner', () => {
    render(<DisclaimerBanner />);
    expect(screen.getByText(SCORE_DISCLAIMER)).toBeInTheDocument();
  });

  it('renders CompletenessMeter progressbar', () => {
    render(<CompletenessMeter completeness={0.75} />);
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '75');
  });

  it('displays Not in database yet badge and No reference on file without inventing explanations', () => {
    render(
      <IngredientCard
        item={{
          position: 3,
          rawText: 'Regional Herb Extract',
          status: 'UNRECOGNIZED',
          references: [],
        }}
      />
    );
    expect(screen.getByText('Not in database yet')).toBeInTheDocument();
    expect(screen.getByText(NO_REFERENCE_TEXT)).toBeInTheDocument();
  });

  it('renders LandingPage with both dominant scan CTAs and clearly labeled example', () => {
    render(
      <MemoryRouter>
        <LandingPage />
      </MemoryRouter>
    );
    expect(screen.getByText('Scan Product Photo')).toBeInTheDocument();
    expect(screen.getByText('Scan Ingredients Photo')).toBeInTheDocument();
    expect(screen.getByText(/Illustrative example only/i)).toBeInTheDocument();
  });
});
