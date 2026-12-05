export class NotFoundError extends Error {
  readonly code = 'NOT_FOUND';

  constructor(message = 'Recurso não encontrado') {
    super(message);
    this.name = 'NotFoundError';
  }
}

export class ValidationError extends Error {
  readonly code = 'VALIDATION_ERROR';

  constructor(message: string) {
    super(message);
    this.name = 'ValidationError';
  }
}

export class BusinessRuleError extends Error {
  readonly code = 'BUSINESS_RULE';

  constructor(message: string) {
    super(message);
    this.name = 'BusinessRuleError';
  }
}

export class ConflictError extends Error {
  readonly code = 'CONFLICT';

  constructor(message: string) {
    super(message);
    this.name = 'ConflictError';
  }
}

export class TooManyRequestsError extends Error {
  readonly code = 'TOO_MANY_REQUESTS';

  constructor(message: string) {
    super(message);
    this.name = 'TooManyRequestsError';
  }
}

export class ForbiddenError extends Error {
  readonly code = 'FORBIDDEN';

  constructor(message = 'Sem permissão para esta ação') {
    super(message);
    this.name = 'ForbiddenError';
  }
}

