const { writeFileSync } = require('node:fs');
const { lexicographicSortSchema, printSchema } = require('graphql');
const { schema } = require('../dist/shared/graphql/schema');
writeFileSync('schema.graphql', printSchema(lexicographicSortSchema(schema)) + '\n');
