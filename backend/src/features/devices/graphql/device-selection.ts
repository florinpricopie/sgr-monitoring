import { historyLimit } from '../../../shared/domain/history';
import {
  getDirectiveValues, GraphQLIncludeDirective, GraphQLSkipDirective, Kind,
  type GraphQLResolveInfo, type SelectionSetNode,
} from 'graphql';

// Validation bounds fragment expansion and excludes incompatible types. Count aliases
// separately for response cost, but load each underlying section only once.
export function deviceSelection(info: GraphQLResolveInfo) {
  const fields = new Set<string>();
  let cost = 1;
  function collect(set: SelectionSetNode, level: 'connection' | 'device' | 'nested', multiplier: number) {
    for (const node of set.selections) {
      if (getDirectiveValues(GraphQLSkipDirective, node, info.variableValues)?.if === true ||
          getDirectiveValues(GraphQLIncludeDirective, node, info.variableValues)?.if === false) continue;
      if (node.kind !== Kind.FIELD) {
        const fragment = node.kind === Kind.INLINE_FRAGMENT ? node : info.fragments[node.name.value];
        collect(fragment.selectionSet, level, multiplier);
        continue;
      }
      const name = node.name.value;
      const deviceLevel = level === 'device';
      if (deviceLevel) fields.add(name);
      cost += multiplier;
      if (deviceLevel && name === 'historyRevision') cost += 2 * historyLimit;
      const history = deviceLevel && (name === 'events' || name === 'notifications');
      if (!node.selectionSet) continue;
      if (level === 'connection') {
        if (name === 'edges') collect(node.selectionSet, 'connection', multiplier);
        if (name === 'node' || name === 'nodes') collect(node.selectionSet, 'device', multiplier);
      } else {
        collect(node.selectionSet, 'nested', history ? historyLimit : multiplier);
      }
    }
  }
  const root = info.fieldName === 'devicesConnection' ? 'connection' : 'device';
  for (const node of info.fieldNodes) if (node.selectionSet) collect(node.selectionSet, root, 1);
  return {
    cost,
    selection: {
      version: fields.has('version'),
      locationName: fields.has('locationName'),
      latitude: fields.has('latitude'),
      longitude: fields.has('longitude'),
      mode: fields.has('mode'),
      modeName: fields.has('modeName'),
      freezeReason: fields.has('freezeReason'),
      latestReading: fields.has('latestReading'),
      ownerLanguage: fields.has('ownerLanguage'),
      modeVersion: fields.has('modeVersion'),
      lastModeCommandId: fields.has('lastModeCommandId'),
      latestCommand: fields.has('latestCommand'),
      events: fields.has('events'),
      historyRevision: fields.has('historyRevision'),
      notifications: fields.has('notifications'),
    },
  };
}
