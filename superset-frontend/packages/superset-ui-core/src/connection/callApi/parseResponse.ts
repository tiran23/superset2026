/*
 * Licensed to the Apache Software Foundation (ASF) under one
 * or more contributor license agreements.  See the NOTICE file
 * distributed with this work for additional information
 * regarding copyright ownership.  The ASF licenses this file
 * to you under the Apache License, Version 2.0 (the
 * "License"); you may not use this file except in compliance
 * with the License.  You may obtain a copy of the License at
 *
 *   http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing,
 * software distributed under the License is distributed on an
 * "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY
 * KIND, either express or implied.  See the License for the
 * specific language governing permissions and limitations
 * under the License.
 */
import _JSONbig from 'json-bigint';
import { cloneDeepWith } from 'lodash';
import { JSONParser } from '@streamparser/json';
import { ParseMethod, TextResponse, JsonResponse } from '../types';

const JSONbig = _JSONbig({
  constructorAction: 'preserve',
});

// Стриминговый парсинг для очень больших JSON (> 500 МБ)
async function parseStreamingJSON(response: Response): Promise<any> {
  return new Promise((resolve, reject) => {
    const parser = new JSONParser({ paths: ['$'], keepStack: false });
    let result: any;
    const startTime = Date.now();

    parser.onValue = parsedInfo => {
      result = parsedInfo.value;
    };

    parser.onEnd = () => {
      const endTime = Date.now();
      // try {
      //   const jsonBytes = new TextEncoder().encode(
      //     JSON.stringify(result),
      //   ).length;
      //   const jsonSizeMB = (jsonBytes / (1024 * 1024)).toFixed(2);
      //   console.log(
      //     `[parseStreamingJSON] Parsed JSON size: ${jsonBytes} bytes (${jsonSizeMB} MB)`,
      //   );
      // } catch (sizeErr) {
      //   console.warn(
      //     '[parseStreamingJSON] Failed to calculate parsed JSON size',
      //     sizeErr,
      //   );
      // }
      console.log(`[parseStreamingJSON] Time taken: ${endTime - startTime}ms`);
      resolve(result);
    };

    parser.onError = (err: Error) => {
      reject(err);
    };

    const reader = response.body!.getReader();
    const decoder = new TextDecoder();

    const pump = async (): Promise<void> => {
      const { done, value } = await reader.read();
      if (done) {
        parser.end();
        return;
      }
      try {
        parser.write(decoder.decode(value, { stream: true }));
        await pump();
      } catch (err) {
        reject(err);
      }
    };

    pump().catch(reject);
  });
}

export default async function parseResponse<T extends ParseMethod = 'json'>(
  apiPromise: Promise<Response>,
  parseMethod?: T,
  useStreaming = true,
) {
  type ReturnType = T extends 'raw' | null
    ? Response
    : T extends 'json' | 'json-bigint' | undefined
      ? JsonResponse
      : T extends 'text'
        ? TextResponse
        : never;
  const response = await apiPromise;
  // reject failed HTTP requests with the raw response
  if (!response.ok) {
    return Promise.reject(response);
  }
  if (parseMethod === null || parseMethod === 'raw') {
    return response as ReturnType;
  }
  if (parseMethod === 'text') {
    const text = await response.text();
    const result: TextResponse = {
      response,
      text,
    };
    return result as ReturnType;
  }
  if (parseMethod === 'json-bigint') {
    // Пытаемся стандартный парсинг; если вернулся пустой результат или ошибка — стриминг
    if (useStreaming) {
      // const contentLength = response.headers.get('content-length');
      // if (contentLength && Number(contentLength) > 9.5 * 1024 * 1024) {
      //   const streamed = await parseStreamingJSON(response);
      //   const result: JsonResponse = {
      //     response,
      //     json: streamed,
      //   };
      //   return result as ReturnType;
      // }
      const clonedResponse = response.clone();
      try {
        const json = await response.json();
        if (json === '') {
          const streamed = await parseStreamingJSON(clonedResponse);
          const result: JsonResponse = {
            response,
            json: streamed,
          };
          return result as ReturnType;
        }
        // const jsonBytes = new TextEncoder().encode(JSON.stringify(json)).length;
        // const jsonSizeMB = (jsonBytes / (1024 * 1024)).toFixed(2);
        // console.log(
        //   `[parseStreamingJSON] Parsed JSON size: ${jsonBytes} bytes (${jsonSizeMB} MB)`,
        // );
        const result: JsonResponse = {
          response,
          json,
        };
        return result as ReturnType;
      } catch (err) {
        const streamed = await parseStreamingJSON(clonedResponse);
        const result: JsonResponse = {
          response,
          json: streamed,
        };
        return result as ReturnType;
      }
    }
    const rawData = await response.text();
    const json = JSONbig.parse(rawData);
    const result: JsonResponse = {
      response,
      // `json-bigint` could not handle floats well, see sidorares/json-bigint#62
      // TODO: clean up after json-bigint>1.0.1 is released
      json: cloneDeepWith(json, (value: any) =>
        value?.isInteger?.() === false ? Number(value) : undefined,
      ),
    };
    return result as ReturnType;
  }
  // by default treat this as json
  if (parseMethod === undefined || parseMethod === 'json') {
    if (useStreaming) {
      // const contentLength = response.headers.get('content-length');
      // if (contentLength && Number(contentLength) > 9.5 * 1024 * 1024) {
      //   const streamed = await parseStreamingJSON(response);
      //   const result: JsonResponse = {
      //     response,
      //     json: streamed,
      //   };
      //   return result as ReturnType;
      // }
      // Пытаемся стандартный парсинг; если вернулся пустой результат или ошибка — стриминг
      const clonedResponse = response.clone();
      try {
        const json = await response.json();
        if (json === '') {
          const streamed = await parseStreamingJSON(clonedResponse);
          const result: JsonResponse = {
            response,
            json: streamed,
          };
          return result as ReturnType;
        }
        const result: JsonResponse = {
          json,
          response,
        };
        return result as ReturnType;
      } catch (err) {
        const streamed = await parseStreamingJSON(clonedResponse);
        const result: JsonResponse = {
          response,
          json: streamed,
        };
        return result as ReturnType;
      }
    }
    const json = await response.json();
    const result: JsonResponse = {
      json,
      response,
    };
    return result as ReturnType;
  }
  throw new Error(
    `Expected parseResponse=json|json-bigint|text|raw|null, got '${parseMethod}'.`,
  );
}

// OLD
// export default async function parseResponse<T extends ParseMethod = 'json'>(
//   apiPromise: Promise<Response>,
//   parseMethod?: T,
// ) {
//   type ReturnType = T extends 'raw' | null
//     ? Response
//     : T extends 'json' | 'json-bigint' | undefined
//       ? JsonResponse
//       : T extends 'text'
//         ? TextResponse
//         : never;
//   const response = await apiPromise;
//   // reject failed HTTP requests with the raw response
//   if (!response.ok) {
//     return Promise.reject(response);
//   }
//   if (parseMethod === null || parseMethod === 'raw') {
//     return response as ReturnType;
//   }
//   if (parseMethod === 'text') {
//     const text = await response.text();
//     const result: TextResponse = {
//       response,
//       text,
//     };
//     return result as ReturnType;
//   }
//   if (parseMethod === 'json-bigint') {
//     const rawData = await response.text();
//     const json = JSONbig.parse(rawData);
//     const result: JsonResponse = {
//       response,
//       // `json-bigint` could not handle floats well, see sidorares/json-bigint#62
//       // TODO: clean up after json-bigint>1.0.1 is released
//       json: cloneDeepWith(json, (value: any) =>
//         value?.isInteger?.() === false ? Number(value) : undefined,
//       ),
//     };
//     return result as ReturnType;
//   }
//   // by default treat this as json
//   if (parseMethod === undefined || parseMethod === 'json') {
//     const json = await response.json();
//     const result: JsonResponse = {
//       json,
//       response,
//     };
//     return result as ReturnType;
//   }
//   throw new Error(
//     `Expected parseResponse=json|json-bigint|text|raw|null, got '${parseMethod}'.`,
//   );
// }
