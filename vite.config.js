import { compelemCompiler } from '@compelem/compiler';
import path, { resolve } from 'path';
import dts from 'vite-plugin-dts';

export default {
    base: './',
    plugins: [
        // 装饰器（@tag/@event）由 vite 自身转换；@state/@prop/@watch 已在编译期被
        // compelemCompiler 消费掉，不再依赖额外的 legacy 装饰器降级插件。
        compelemCompiler({ knownDirectives: ['outlet'] }),
        dts({
            tsconfigPath: path.resolve(__dirname, 'tsconfig.build.json'),
            outDir: 'dist/types',
            insertTypesEntry: true,
        }),
    ],
    build: {
        outDir: 'dist',
        emptyOutDir: true,
        minify: false,
        lib: {
            entry: resolve(__dirname, 'src/index.ts'), // 入口文件，包含导出组件的代码
            name: 'compelem-router', // 打包后的库名称，将会是 UMD/ESM/IIFE 格式的库名
            formats: ['es', 'umd'],
            // UMD 产物在 "type": "module" 下必须用 .cjs 后缀才能被 require 正确识别
            fileName: (format) => (format === 'es' ? 'index.es.js' : 'index.umd.cjs'),
        },
        rollupOptions: {
            external: ['compelem', 'myfx', 'query-string'],
        }
    }
}
