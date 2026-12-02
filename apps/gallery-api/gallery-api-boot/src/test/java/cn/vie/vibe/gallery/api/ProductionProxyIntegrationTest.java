package cn.vie.vibe.gallery.api;

import jakarta.servlet.http.HttpServletRequest;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.springframework.boot.autoconfigure.AutoConfigurations;
import org.springframework.boot.autoconfigure.web.servlet.ServletWebServerFactoryAutoConfiguration;
import org.springframework.boot.env.YamlPropertySourceLoader;
import org.springframework.boot.test.context.runner.WebApplicationContextRunner;
import org.springframework.boot.web.servlet.FilterRegistrationBean;
import org.springframework.core.io.ClassPathResource;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.web.filter.ForwardedHeaderFilter;
import org.testcontainers.DockerClientFactory;
import org.testcontainers.containers.GenericContainer;
import org.testcontainers.containers.Network;
import org.testcontainers.images.builder.Transferable;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.concurrent.atomic.AtomicReference;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

class ProductionProxyIntegrationTest {
    @Test
    void proxyAndSpringUseTheRealClientEvenWhenForwardingHeadersAreForged() throws Exception {
        boolean dockerAvailable = DockerClientFactory.instance().isDockerAvailable();
        if (!dockerAvailable && "true".equalsIgnoreCase(System.getenv("CI"))) {
            throw new IllegalStateException("Docker is required for proxy integration tests in CI");
        }
        Assumptions.assumeTrue(dockerAvailable, "Docker is unavailable");

        Path root = Path.of("").toAbsolutePath();
        while (root != null && !Files.isRegularFile(root.resolve("infra/nginx-prod-ssl.conf"))) root = root.getParent();
        assertNotNull(root, "Could not find production Nginx configuration");
        String config = Files.readString(root.resolve("infra/nginx-prod-ssl.conf"))
                .replace("listen 80;", "listen 18081;")
                .replace("listen 443 ssl http2;", "listen 80;")
                .replaceAll("(?m)^\\h*ssl_[^;]*;\\h*\\R?", "")
                .replace("http://localhost:8088", "http://127.0.0.1:18080")
                + "\nserver { listen 18080; location / { return 200 "
                + "\"$http_forwarded|$http_x_forwarded_for|$http_x_real_ip\"; } }\n";
        ForwardedHeaderFilter filter = productionFilter();

        try (Network network = Network.newNetwork();
             GenericContainer<?> proxy = new GenericContainer<>("nginx:alpine").withNetwork(network)
                     .withNetworkAliases("proxy").withCopyToContainer(Transferable.of(config), "/etc/nginx/conf.d/default.conf");
             GenericContainer<?> first = new GenericContainer<>("nginx:alpine").withNetwork(network).withCommand("sleep", "180");
             GenericContainer<?> second = new GenericContainer<>("nginx:alpine").withNetwork(network).withCommand("sleep", "180")) {
            proxy.start();
            first.start();
            second.start();
            String firstAddress = effectiveAddress(first, "/api/test", "198.51.100.1", filter);
            assertEquals(firstAddress, effectiveAddress(first, "/api/test", "198.51.100.2", filter));
            assertEquals(firstAddress, effectiveAddress(first, "/s/test", "198.51.100.3", filter));
            assertNotEquals(firstAddress, effectiveAddress(second, "/api/test", "198.51.100.1", filter));
        }
    }

    private static ForwardedHeaderFilter productionFilter() throws Exception {
        var production = new YamlPropertySourceLoader().load("production", new ClassPathResource("application-prod.yml"));
        AtomicReference<ForwardedHeaderFilter> filter = new AtomicReference<>();
        new WebApplicationContextRunner()
                .withConfiguration(AutoConfigurations.of(ServletWebServerFactoryAutoConfiguration.class))
                .withInitializer(context -> production.forEach(source -> context.getEnvironment().getPropertySources().addFirst(source)))
                .run(context -> {
                    FilterRegistrationBean<?> registration = context.getBean("forwardedHeaderFilter", FilterRegistrationBean.class);
                    assertTrue(registration.isEnabled());
                    filter.set((ForwardedHeaderFilter) registration.getFilter());
                });
        return filter.get();
    }

    private static String effectiveAddress(GenericContainer<?> client, String path, String forgedAddress,
                                           ForwardedHeaderFilter filter) throws Exception {
        var response = client.execInContainer("wget", "-qO-", "--header=Forwarded: for=" + forgedAddress,
                "--header=X-Forwarded-For: " + forgedAddress, "--header=X-Real-IP: " + forgedAddress,
                "http://proxy" + path);
        assertEquals(0, response.getExitCode(), response.getStderr());
        String[] headers = response.getStdout().split("\\|", -1);
        assertEquals(3, headers.length);
        assertEquals("", headers[0]);
        assertEquals(headers[1], headers[2]);
        assertNotEquals(forgedAddress, headers[1]);

        MockHttpServletRequest request = new MockHttpServletRequest();
        request.setRemoteAddr("127.0.0.1");
        request.addHeader("X-Forwarded-For", headers[1]);
        AtomicReference<String> address = new AtomicReference<>();
        filter.doFilter(request, new MockHttpServletResponse(),
                (filtered, responseIgnored) -> address.set(((HttpServletRequest) filtered).getRemoteAddr()));
        return address.get();
    }
}
