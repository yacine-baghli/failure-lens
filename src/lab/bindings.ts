import type { Plugin } from 'vite'

/**
 * MuJoCo 4.2.0's distributed Emscripten JS uses two string-compiled embind
 * functions. Browser CSP permits WebAssembly, but prohibits eval and Function.
 * Use closures for the same conversions in the production worker. The original
 * WASM stays unmodified. Native Node experiments use upstream bindings.
 */
export function browserBindings(): Plugin {
  return {
    name: 'mujoco-static-bindings',
    enforce: 'pre',
    apply: 'build',
    transform(source, id) {
      if (!id.endsWith('/@mujoco/mujoco/mujoco.js')) return
      function replace(start: string, until: string, replacement: string) {
        const a = source.indexOf(start)
        const b = source.indexOf(until, a)
        if (a < 0 || b <= a) throw Error('Review MuJoCo bindings after this package update.')
        source = source.slice(0, a) + replacement + source.slice(b)
      }
      replace(
        'var ENVIRONMENT_IS_NODE=',
        'var arguments_=',
        'var require;var ENVIRONMENT_IS_NODE=false;var ENVIRONMENT_IS_SHELL=false;',
      )
      replace('function createJsInvoker(', 'function getRequiredArgCount(', '')
      replace(
        'var closureArgs=[humanName,',
        'var heap32VectorToArray=',
        `
        function invoke(...values) {
          checkArgCount(values.length,minArgs,expectedArgCount,humanName,throwBindingError)
          const stack=needsDestructorStack?[]:null
          const wire=[cppTargetFunc]
          const first=isClassMethodFunc?1:2
          for(let i=first;i<argCount;i++) {
            wire.push(argTypes[i].toWireType(stack,i===1?this:values[i-2]))
          }
          const result=cppInvokerFunc(...wire)
          if(stack) runDestructors(stack)
          else for(let i=first;i<argCount;i++) {
            const destroy=argTypes[i].destructorFunction
            if(destroy)destroy(wire[i-first+1])
          }
          if(returns)return argTypes[0].fromWireType(result)
        }
        Object.defineProperty(invoke,"length",{value:expectedArgCount})
        return createNamedFunction(humanName,invoke)
      }
      `,
      )
      replace(
        'var functionBody=`return function (obj, func, destructorsRef, args)',
        'var functionName=`methodCaller',
        `
        function invokerFunction(obj,func,destructorsRef,args) {
          const values=[]
          let offset=0
          for(const field of types){
            values.push(field.readValueFromPointer(args+offset))
            offset+=field.argPackAdvance
          }
          const rv=kind===1?Reflect.construct(func,values):kind===0?func.call(obj,...values):func.call(...values)
          if(!retType.isVoid)return emval_returnValue(retType,destructorsRef,rv)
        }
      `,
      )
      if (source.includes('new Function(')) throw Error('Unexpected dynamic binding in MuJoCo.')
      return { code: source, map: null }
    },
  }
}
