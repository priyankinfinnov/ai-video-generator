export interface PaginationParams {
  page: number;
  limit: number;
  skip: number;
  take: number;
}

export interface PaginationMeta {
  page: number;
  limit: number;
  totalCount: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPrevPage: boolean;
}

export interface PaginatedResponse<T> {
  data: T[];
  pagination: PaginationMeta;
}

/**
 * Parses query parameters (e.g. ?page=1&limit=10 or ?page=2&pageSize=20)
 * into sanitized pagination offsets.
 */
export function parsePagination(
  query: Record<string, unknown> = {},
  defaultLimit: number = 10,
  maxLimit: number = 100
): PaginationParams {
  const safeQuery = query || {};
  let page = 1;
  if (safeQuery.page !== undefined && safeQuery.page !== null) {
    const parsedPage = parseInt(String(safeQuery.page), 10);
    if (!isNaN(parsedPage) && parsedPage > 0) {
      page = parsedPage;
    }
  }

  let limit = defaultLimit;
  const rawLimit = safeQuery.limit ?? safeQuery.pageSize;
  if (rawLimit !== undefined && rawLimit !== null) {
    const parsedLimit = parseInt(String(rawLimit), 10);
    if (!isNaN(parsedLimit) && parsedLimit > 0) {
      limit = Math.min(parsedLimit, maxLimit);
    }
  }

  const skip = (page - 1) * limit;
  const take = limit;

  return { page, limit, skip, take };
}

/**
 * Builds a standardized paginated response envelope.
 */
export function formatPaginatedResponse<T>(
  data: T[],
  totalCount: number,
  params: { page: number; limit: number }
): PaginatedResponse<T> {
  const totalPages = totalCount === 0 ? 0 : Math.ceil(totalCount / params.limit);
  const hasNextPage = params.page < totalPages;
  const hasPrevPage = params.page > 1 && totalPages > 0;

  return {
    data,
    pagination: {
      page: params.page,
      limit: params.limit,
      totalCount,
      totalPages,
      hasNextPage,
      hasPrevPage,
    },
  };
}
