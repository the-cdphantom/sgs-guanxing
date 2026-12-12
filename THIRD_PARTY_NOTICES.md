# 第三方许可与来源

## Leper

来源：https://github.com/llsccm/Leper/tree/dd0bbac24d70893c118f0d1c980ea306a5196096
上游仓库附有 GPL v3 许可，正文见 `vendor/leper/LICENSE`。
保留文件：Byte.js、CtrUtil.js、decrypt.wasm。
修改：CtrUtil.Init 接受传入的 WASM 字节，返回初始化 Promise，并传播错误；不在浏览器引用 Node fs。

`decrypt.wasm` 与该上游版本的二进制一致。上游仓库只提供了这一 WASM 的二进制和 JavaScript 接口，尚未找到对应的可修改源码及构建说明。

## fflate 0.8.2

来源：https://github.com/101arrowz/fflate
以下为原始 MIT 许可：
MIT License

Copyright (c) 2023 Arjun Barrett

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
