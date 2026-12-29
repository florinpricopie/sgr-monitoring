import { GraphQLError, Kind, type SelectionSetNode, type ValidationRule } from 'graphql';

// Charge every spread, including repeated fragments. The finite budget also stops cycles.
export const queryLimits: ValidationRule = context => ({
  OperationDefinition(operation) {
    let remaining = 64;
    function withinBudget(set: SelectionSetNode, depth: number, maxDepth = 4): boolean {
      for (const selection of set.selections) {
        if (--remaining < 0) return false;
        if (selection.kind === Kind.FIELD) {
          if (depth > maxDepth) return false;
          // Charge every application root selection, including aliases.
          if (depth === 1 && !selection.name.value.startsWith('__') && (remaining -= 15) < 0) return false;
          // Allow the extra edges.node levels only under the paginated catalog.
          const limit = depth === 1 && selection.name.value === 'devicesConnection' ? 6 : maxDepth;
          if (selection.selectionSet && !withinBudget(selection.selectionSet, depth + 1, limit)) return false;
        } else {
          const fragment = selection.kind === Kind.FRAGMENT_SPREAD
            ? context.getFragment(selection.name.value) : selection;
          if (fragment && !withinBudget(fragment.selectionSet, depth, maxDepth)) return false;
        }
      }
      return true;
    }
    if (!withinBudget(operation.selectionSet, 1)) {
      context.reportError(new GraphQLError('Query exceeds depth or cost limit', { nodes: operation }));
    }
  },
});

export class InvalidCatalogPage extends Error {}
export class CatalogLimitExceeded extends Error {}
