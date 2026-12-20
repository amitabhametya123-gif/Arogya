/**
 * Generates an OpenAPI 3.0 specification documenting all AROGYA /api/v1 endpoints.
 */
export function buildOpenApiSpec() {
  return {
    openapi: '3.0.3',
    info: {
      title: 'AROGYA API',
      version: '0.1.0',
      description:
        'AI-assisted food and cosmetic product analysis API. All errors follow { error: { code, message, details? } }.',
    },
    servers: [{ url: '/api/v1' }],
    components: {
      securitySchemes: {
        bearerAuth: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'JWT',
        },
        refreshCookie: {
          type: 'apiKey',
          in: 'cookie',
          name: 'arogya_refresh',
        },
      },
      schemas: {
        ErrorEnvelope: {
          type: 'object',
          properties: {
            error: {
              type: 'object',
              properties: {
                code: { type: 'string' },
                message: { type: 'string' },
                details: {},
              },
              required: ['code', 'message'],
            },
          },
        },
      },
    },
    paths: {
      '/health': { get: { summary: 'Liveness probe', responses: { '200': { description: 'OK' } } } },
      '/ready': { get: { summary: 'Readiness probe', responses: { '200': { description: 'Ready' }, '503': { description: 'Not ready' } } } },
      '/auth/register': { post: { summary: 'Create account', responses: { '201': { description: 'Created' } } } },
      '/auth/login': { post: { summary: 'Sign in', responses: { '200': { description: 'Authenticated' } } } },
      '/auth/refresh': { post: { summary: 'Rotate refresh token', responses: { '200': { description: 'Rotated' } } } },
      '/auth/logout': { post: { summary: 'Revoke session', responses: { '200': { description: 'Logged out' } } } },
      '/auth/forgot-password': { post: { summary: 'Request password reset', responses: { '200': { description: 'Accepted' } } } },
      '/auth/reset-password': { post: { summary: 'Reset password with token', responses: { '200': { description: 'Reset complete' } } } },
      '/users/me': {
        get: { summary: 'Get current profile', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Profile' } } },
        patch: { summary: 'Update profile & preferences', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Updated' } } },
        delete: { summary: 'Delete account and images', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Deleted' } } },
      },
      '/users/me/export': { get: { summary: 'Export personal data (JSON)', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Export JSON' } } } },
      '/scans/product': { post: { summary: 'Upload 1-5 product photos & start identification', security: [{ bearerAuth: [] }], responses: { '202': { description: 'Accepted' } } } },
      '/scans/ingredients': { post: { summary: 'Upload 1-5 label photos & start OCR extraction', security: [{ bearerAuth: [] }], responses: { '202': { description: 'Accepted' } } } },
      '/scans': { get: { summary: 'List user scan history', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Paginated scans' } } } },
      '/scans/{id}': {
        get: { summary: 'Get scan status, extracted text, candidates', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Scan detail' } } },
        delete: { summary: 'Delete scan and images', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Deleted' } } },
      },
      '/scans/{id}/text': { patch: { summary: 'Save user-corrected OCR text', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Updated' } } } },
      '/scans/{id}/images': { post: { summary: 'Add additional photos to scan', security: [{ bearerAuth: [] }], responses: { '202': { description: 'Accepted' } } } },
      '/scans/{id}/confirm': { post: { summary: 'Confirm candidate or reviewed text & run scoring', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Analysis result' } } } },
      '/products/search': { get: { summary: 'Search internal DB + cached OFF/OBF', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Paginated products' } } } },
      '/products/{id}': { get: { summary: 'Product detail with provenance & license attribution', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Product' } } } },
      '/products/{id}/analysis': { get: { summary: 'Latest analysis for product', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Analysis' } } } },
      '/products/{id}/alternatives': { get: { summary: 'Comparable higher-scoring alternatives', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Alternatives' } } } },
      '/products/compare': { post: { summary: 'Compare 2-4 products side by side', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Comparison' } } } },
      '/products/submissions': { post: { summary: 'Submit unknown product for review', security: [{ bearerAuth: [] }], responses: { '201': { description: 'Submitted' } } } },
      '/ingredients/search': { get: { summary: 'Search ingredient & additive knowledge base', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Paginated ingredients' } } } },
      '/ingredients/{id}': { get: { summary: 'Ingredient detail with scientific references', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Ingredient' } } } },
      '/favorites': {
        get: { summary: 'List favorites', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Favorites' } } },
        post: { summary: 'Add favorite', security: [{ bearerAuth: [] }], responses: { '201': { description: 'Added' } } },
      },
      '/favorites/{productId}': { delete: { summary: 'Remove favorite', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Removed' } } } },
      '/admin/stats': { get: { summary: 'Admin overview statistics', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Stats' } } } },
      '/admin/errors': { get: { summary: 'Error monitoring log', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Errors' } } } },
      '/admin/verification-queue': {
        get: { summary: 'Products pending verification', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Queue' } } },
        post: { summary: 'Verify/reject product', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Updated' } } },
      },
      '/admin/ai-review': {
        get: { summary: 'Candidate selection feedback', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Review items' } } },
        patch: { summary: 'Annotate/mark reviewed', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Updated' } } },
      },
      '/admin/scoring-rules': {
        get: { summary: 'List scoring rule sets', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Rule sets' } } },
        post: { summary: 'Create draft rule set', security: [{ bearerAuth: [] }], responses: { '201': { description: 'Created' } } },
      },
      '/admin/scoring-rules/{id}/preview': { post: { summary: 'Preview draft impact on sample products', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Preview diff' } } } },
      '/admin/scoring-rules/{id}/publish': { post: { summary: 'Publish immutable rule set', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Published' } } } },
      '/admin/submissions': { get: { summary: 'List user product submissions', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Submissions' } } } },
      '/admin/submissions/{id}/approve': { post: { summary: 'Approve submission', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Approved' } } } },
      '/admin/submissions/{id}/reject': { post: { summary: 'Reject submission', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Rejected' } } } },
    },
  };
}
