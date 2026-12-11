const path = require('path');
const TerserPlugin = require('terser-webpack-plugin');

module.exports = (_env, argv) => {
    const isDev = argv.mode !== 'production';
    return {
        entry: path.join(__dirname, 'src/index.js'),
        output: {
            path: path.join(__dirname, 'dist/'),
            filename: 'index.js',
            chunkFilename: '[name].js',
            module: true,
            clean: true,
        },
        experiments: { outputModule: true },
        module: {
            rules: [
                {
                    test: /\.js/,
                    exclude: /node_modules/,
                },
                {
                    test: /\.css/,
                    use: ['style-loader', 'css-loader'],
                },
            ],
        },
        performance: { hints: false },
        stats: 'minimal',
        devtool: isDev ? 'source-map' : false,
        // SillyTavern loads dist/index.js as a module; the editor chunk is
        // fetched next to it on first use.
        optimization: {
            minimize: !isDev,
            usedExports: true,
            splitChunks: false,
            runtimeChunk: false,
            minimizer: [new TerserPlugin({ extractComments: false })],
        },
    };
};
