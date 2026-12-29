import { Body, Controller, Post, Req, Res } from '@nestjs/common';
import { GraphQLError, parse } from 'graphql';
import { createHandler } from 'graphql-http';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { CatalogLimitExceeded, InvalidCatalogPage, queryLimits } from './limits';
import { MissingResource } from './missing-resource';
import { schema } from './schema';

export class QueryRoot {
  constructor(readonly fields: object) {}
}

@Controller('graphql')
export class GraphqlEndpoint {
  private readonly handle;

  constructor(root: QueryRoot) {
    this.handle = createHandler({
      schema,
      rootValue: root.fields,
      parse: source => parse(source, { maxTokens: 500 }),
      validationRules: [queryLimits],
      formatError(error) {
        if (!(error instanceof GraphQLError) || !error.path) return error;
        const cause = error.originalError;
        if (cause instanceof InvalidCatalogPage) {
          return new GraphQLError('Expected first from 1 to 100 and a valid device cursor', {
            path: error.path, extensions: { code: 'INVALID_CATALOG_PAGE' },
          });
        }
        if (cause instanceof CatalogLimitExceeded) {
          return new GraphQLError('Catalog exceeds query cost limit', {
            path: error.path, extensions: { code: 'CATALOG_COST_LIMIT' },
          });
        }
        if (cause instanceof MissingResource) {
          return new GraphQLError(cause.message, { path: error.path, extensions: { code: cause.code } });
        }
        return new GraphQLError('Unable to resolve field', { path: error.path });
      },
    });
  }

  @Post()
  async post(@Req() req: IncomingMessage, @Res() res: ServerResponse, @Body() body: Record<string, unknown>) {
    res.setHeader('Cache-Control', 'no-store');
    const [payload, init] = await this.handle({
      method: 'POST', url: req.url!, headers: req.headers, raw: req, context: null, body,
    });
    res.writeHead(init.status, init.headers).end(payload);
  }
}
